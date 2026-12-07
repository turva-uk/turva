/**
 * The browser's checks on a document edited block by block.
 *
 * The server splits a document into blocks and says which ones an editor
 * may change. This module adds the browser's half of the proof, and builds
 * the request a save sends.
 *
 * - `classifyBlocks` decides, as a document opens, which blocks open as
 *   formatted text. The rest are locked and kept exactly as they are.
 * - `classifyField` does the same for a hazard or mitigation narrative,
 *   which is one whole field with no blocks.
 * - `buildSave` turns what the editor holds into the entries a save sends:
 *   the blocks left alone, by name, and the text of the ones that changed.
 * - `unlockedContent` and `lostWords` open a locked block in the editor
 *   when the person asks to, and say which words that would lose.
 *
 * The rule throughout: a block is locked unless it is proven safe, and a
 * save that cannot be proven right is refused with `DocumentIntegrityError`.
 * Nothing here ever falls back to rewriting a whole document.
 */

import { Editor, type JSONContent } from "@tiptap/core";

import { readCallout, shownTitle } from "./callout";
import { isLooseList, markdownEditorExtensions, startOf } from "./extensions";
import { commentBody } from "./htmlComment";
import {
  fidelityParser,
  normalised,
  sameReading,
  stable,
  structureOf,
  typesIn,
  type StructureNode,
} from "./structure";

/** A save, or the opening of a document, that Turva cannot prove is right. */
export class DocumentIntegrityError extends Error {
  /** The ids of the opened blocks concerned, where the fault is in one. */
  readonly blocks: readonly number[];

  constructor(message: string, blocks: readonly number[] = []) {
    super(message);
    this.name = "DocumentIntegrityError";
    this.blocks = blocks;
  }
}

/**
 * A save refused because a part the person unlocked has not been ticked
 * as checked. It is not a fault in the document: the editor shows an error
 * beside each box named, rather than the loud failure.
 */
export class UncheckedPartsError extends DocumentIntegrityError {
  constructor(blocks: readonly number[]) {
    super(
      'Nothing was saved. Tick "I have checked this part" for each part you unlocked or edited as Markdown, then save again.',
      blocks,
    );
    this.name = "UncheckedPartsError";
  }
}

/** One block of a document, as the server sends it. */
export interface OpenedBlock {
  /** Its position in the document, from zero. */
  id: number;
  /** What the server judged it to be: "paragraph", "list", "html" and so on. */
  kind: string;
  /** Its exact source. */
  text: string;
  /** The SHA-256 hash of its stored bytes, in hexadecimal. */
  sha256: string;
  /** Its share of the server's reading of the whole document. */
  structure: StructureNode[];
  /** Whether the server can prove an editor may change it. */
  editable: boolean;
}

/** Why a block is locked. The first check that fails names it. */
export type LockReason =
  /** The server did not call it editable. */
  | "the server locked it"
  /** The editor's dialect reads its text differently from the file's readers. */
  | "the two dialects read it differently"
  /** The editor would show something other than what the file's readers show. */
  | "the editor shows it differently"
  /** Written back out untouched, it would read differently. */
  | "the editor writes it differently"
  /** Written a second time, its text changes again. */
  | "the editor's writing of it does not settle"
  /** It could not be read at all. */
  | "it could not be read";

/** A block with the browser's verdict on it. */
export interface ClassifiedBlock {
  block: OpenedBlock;
  /** True only when every check passed. */
  editable: boolean;
  /** Why it is locked, or null when it is editable. */
  reason: LockReason | null;
  /**
   * The editor's node for an editable block, as it opened. A save compares
   * what the editor holds with this to tell whether the block was changed.
   * Null for a locked block, whose text the editor's writer never sees.
   */
  content: JSONContent | null;
}

/** The browser's verdict on one whole narrative. */
export interface ClassifiedField {
  editable: boolean;
  /** Why the whole narrative is locked, or null when it is editable. */
  reason:
    | LockReason
    | "it holds formatting the two dialects read differently"
    /** Saved untouched, its text would change, though nobody could see how. */
    | "it is not written as the editor writes it"
    | null;
}

/** One top-level part of the document, as the editor now holds it. */
export type EditedPart =
  /**
   * A block the document opened with. `content` is the editor's node for
   * it now. A locked block has none: it cannot be changed, only kept or
   * deleted.
   */
  | { id: number; content?: JSONContent }
  /**
   * A locked block the person unlocked. `content` is what the editor holds
   * in its place now, any number of blocks, and `checked` whether the
   * person ticked "I have checked this part".
   */
  | { id: number; unlocked: { content: readonly JSONContent[]; checked: boolean } }
  /**
   * A locked block whose Markdown the person edited with "Edit Markdown".
   * `text` is the Markdown they wrote, and `checked` whether they ticked
   * "I have checked this part". Only the server can say how it reads.
   */
  | { id: number; markdown: { text: string; checked: boolean } }
  /** A block the person added. */
  | { content: JSONContent }
  /**
   * A change carried over from a save that met a newer version, kept as
   * the person sent it. Its `entries` are sent as they are, each kept part
   * named by the newer version's id, and `covers` are the ids of the newer
   * version's blocks it replaces.
   */
  | { carried: { entries: readonly SaveEntry[]; covers: readonly number[] } };

/** What the editor holds when a person saves. */
export interface Edited {
  /** Every top-level part, in the order shown. */
  parts: EditedPart[];
  /** The ids of the locked blocks the person deleted on purpose. */
  deleted?: readonly number[];
}

/** One entry of a save request. */
export type SaveEntry =
  /**
   * A block left alone. The server copies it from the stored document by
   * its id. The hash says which bytes the person had in front of them, and
   * the structure, for a formatted block, says what the editor showed.
   */
  | { kept: number; hash: string; structure?: StructureNode[] }
  /** A new or changed block: its text, and what the person saw. */
  | { text: string; structure: StructureNode[] }
  /**
   * A locked block's Markdown as the person wrote it. Nobody saw it
   * formatted, so it carries no structure: the server reads it, and the
   * page then shows what was stored.
   */
  | { text: string; markdown: true };

/**
 * The node types a formatted block may hold. The same list as
 * `EDITOR_TYPES` in `app/safetyfiles/blocks.py`: anything else, such as
 * raw HTML or an image, is never loaded into the editor.
 */
const EDITOR_TYPES = new Set([
  "paragraph",
  "admonition",
  "heading",
  "list",
  "table",
  "quote",
  "code",
  "rule",
  "text",
  "emphasis",
  "strong",
  "link",
  "inline_code",
  "break",
  "comment",
]);

/**
 * Formatting a narrative may not hold if it is to open as formatted text.
 * The editor's dialect and the file's readers read each differently, and
 * for a narrative there is no server reading to compare with, so the
 * source itself is searched. Each is proven by the dialect corpus or by
 * the corpus samples. The editor's own writer writes none of them.
 *
 * This is a list, so it can only be as complete as the cases found so
 * far. `dialect.test.ts` measures what it still lets through.
 */
/**
 * A callout's marker. A narrative has no server reading to prove one
 * against, so a narrative holding one stays locked. A document's block is
 * proven against the server's reading, and a changed callout block is
 * checked by its body.
 */
const CALLOUT = /^ *(!!!|\?\?\?)/m;

const READ_DIFFERENTLY: RegExp[] = [
  // A tab. The file's readers turn it into spaces before reading.
  /\t/,
  // A content tab.
  /^ *===/m,
  // A callout, or a collapsible one. A document's callout is proven
  // against the server's reading instead; see `CALLOUT`.
  CALLOUT,
  // An attribute list, such as `{: .wide }` or `{ #scope }`.
  /\{\s*[:.#][^{}\r\n]*\}/,
  // A footnote, and an abbreviation's meaning, which opens a line. A
  // bold or italic link also holds `*[`, and is read alike by everyone.
  /\[\^/,
  /^ {0,3}\*\[[^\]\r\n]*\]:/m,
  // A link defined away from where it is used. The two dialects disagree
  // about which definitions count, and which one wins.
  /^ {0,3}\[[^\]\r\n]*\]:/m,
  // A numbered list written `1)`, which the file's readers show as text.
  /^ *\d+\)[ ]/m,
  // A backslash at the end of a line: a line break to the editor, and a
  // backslash to the file's readers.
  /\\$/m,
];

/**
 * An address written bare. The editor's dialect makes it a link, and the
 * file's readers show it as text. These are looked for only outside the
 * links `WHOLE_LINK` finds, so the editor's own way of writing a link
 * passes.
 */
const BARE_ADDRESSES: RegExp[] = [
  // A web address.
  /(?:https?:\/\/|ftp:\/\/|www\.)/i,
  // An email address.
  /(?<![:/\w.+-])[\w.+-]+@[\w-]+\.[\w-]*[a-z0-9]/i,
];

/**
 * A link written in full, `[words](address)`, or an address in angle
 * brackets. Every reader shows each as a link, whatever addresses its words
 * or its address hold, and the editor writes every link in full. A link
 * with a title, or with brackets in its words, is not found, so an address
 * in one is still counted as bare.
 */
const WHOLE_LINK = /\[(?:[^[\]\\\r\n]|\\.)*\]\((?:[^()\s\\]|\\.)*\)|<[^<>\s]+>/g;

/**
 * Characters nobody can see, so a person cannot have meant to add one, and
 * one could hide a change from a reviewer. The server refuses a save whose
 * changed part gains one, by the same list, `INVISIBLE_CHARACTERS` in
 * `app/safetyfiles/blocks.py`. A test in each suite checks its list against
 * `fixtures/invisible-characters.json`, so the two cannot drift apart.
 */
export const INVISIBLE_CHARACTERS: Readonly<Record<string, string>> = {
  "\u200b": "zero-width space (U+200B)",
  "\u2060": "word joiner (U+2060)",
  "\ufeff": "byte-order mark (U+FEFF)",
  "\u200e": "left-to-right mark (U+200E)",
  "\u200f": "right-to-left mark (U+200F)",
  "\u061c": "Arabic letter mark (U+061C)",
  "\u202a": "left-to-right embedding (U+202A)",
  "\u202b": "right-to-left embedding (U+202B)",
  "\u202c": "pop directional formatting (U+202C)",
  "\u202d": "left-to-right override (U+202D)",
  "\u202e": "right-to-left override (U+202E)",
  "\u2066": "left-to-right isolate (U+2066)",
  "\u2067": "right-to-left isolate (U+2067)",
  "\u2068": "first strong isolate (U+2068)",
  "\u2069": "pop directional isolate (U+2069)",
};

/** Pasted text, made ready to go into the editor. */
export interface CleanedPaste {
  text: string;
  /** Whether any character nobody can see was taken out. */
  removedInvisible: boolean;
}

/**
 * Make pasted text ready for the editor. A tab becomes four spaces, since
 * the file's readers turn it into spaces and a save of one is refused, and
 * each character nobody can see is taken out.
 */
export function cleanedForPaste(text: string): CleanedPaste {
  const visible = [...text]
    .filter((character) => !(character in INVISIBLE_CHARACTERS))
    .join("");

  return { text: visible.replace(/\t/g, "    "), removedInvisible: visible !== text };
}

/** A line indented by anything but a multiple of four spaces. */
const ODDLY_INDENTED = /^(?: {4})* {1,3}[^ ]/;
const LIST_ITEM = /^ *(?:[-*+]|\d+[.)])(?: |$)/;
/** A numbered list item, for finding a list that does not start at 1. */
const NUMBERED_ITEM = /^ *(\d+)\.(?: |$)/;
const FENCE = /^ *(`{3,}|~{3,})/;
/** A heading both dialects read alike: one to six hashes, a space, then text. */
const PLAIN_HEADING = /^#{1,6} +[^\s#]/;
/** The line under a table's headings, which says how each column is aligned. */
const TABLE_RULE = /^ *\|?(?: *:?-+:? *\|)+ *(?::?-+:? *)?$/;

/**
 * Decide which blocks of a document open as formatted text.
 *
 * A block is editable only when all of these hold: the server calls it
 * editable; the editor's dialect reads its text as the server did; the
 * editor's own document for it shows the same; written back out untouched
 * it reads the same; and written a second time its text does not change.
 * This is proven as the document opens, because an editor can lose
 * content while reading a file, before anyone types.
 *
 * The browser can only lock a block, never unlock one the server locked.
 * Classifying changes no byte: every block keeps the text it came with.
 */
export function classifyBlocks(blocks: readonly OpenedBlock[]): ClassifiedBlock[] {
  const scribe = new Scribe();

  try {
    return blocks.map((block) => {
      const verdict = block.editable ? proven(block.text, block.structure, scribe) : null;

      if (verdict === null) return locked(block, "the server locked it");

      return typeof verdict === "string"
        ? locked(block, verdict)
        : { block, editable: true, reason: null, content: verdict };
    });
  } finally {
    scribe.destroy();
  }
}

/**
 * Decide whether a hazard or mitigation narrative opens as formatted text.
 *
 * A narrative is saved as one whole field, so the server sends no blocks
 * for it and the browser decides alone. It answers for the whole field at
 * once, never part of it. The field is editable only when it holds none of
 * the formatting the two dialects read differently, and it passes the same
 * proof as a block against the editor's own reading of it.
 */
export function classifyField(text: string): ClassifiedField {
  // An empty narrative holds nothing to lose.
  if (text.trim() === "") return { editable: true, reason: null };
  if (readDifferently(text)) {
    return { editable: false, reason: "it holds formatting the two dialects read differently" };
  }
  // Before any reading of it: raw HTML and images never build an element.
  if (htmlOrImagesIn(text).length > 0) {
    return { editable: false, reason: "the two dialects read it differently" };
  }

  const scribe = new Scribe();

  try {
    const verdict = proven(text, structureOf(text), scribe, { anyNumberOfBlocks: true });

    if (typeof verdict === "string") return { editable: false, reason: verdict };

    // The last check, and the strictest. No server reads a narrative
    // before it opens, so it opens as formatted text only when it is
    // already, character for character, what the editor writes. Saving it
    // untouched then changes nothing at all, seen or unseen.
    scribe.read(text);
    if (scribe.write().trimEnd() !== text.trimEnd()) {
      return { editable: false, reason: "it is not written as the editor writes it" };
    }

    return { editable: true, reason: null };
  } catch {
    return { editable: false, reason: "it could not be read" };
  } finally {
    scribe.destroy();
  }
}

/**
 * Build the entries a save sends, from the blocks the document opened
 * with and what the editor holds now.
 *
 * A block is kept only when the editor's content for it equals what it
 * opened with. Anything else is written out whole and sent with the
 * structure the person sees, after proving that its text reads back as
 * exactly that. A formatted block that was moved or copied is sent as a
 * changed block, since only a block still in its place can be kept.
 *
 * A locked block the person unlocked is sent as new blocks, one for each
 * block the editor holds in its place, and only once its box is ticked.
 *
 * Throws `UncheckedPartsError` when any unlocked block's box is not
 * ticked. Throws `DocumentIntegrityError`, and returns nothing, when a
 * locked block was changed, moved, copied or lost without being deleted;
 * when a part names a block the document did not open with; or when a
 * changed block's text would not read as the person sees it.
 */
export function buildSave(opened: readonly ClassifiedBlock[], edited: Edited): SaveEntry[] {
  const byId = new Map(opened.map((each) => [each.block.id, each]));
  const deleted = new Set(edited.deleted ?? []);
  const entries: SaveEntry[] = [];
  const kept = new Set<number>();
  const unlocked = new Set<number>();
  const unchecked = edited.parts.flatMap((part) => {
    if ("unlocked" in part && !part.unlocked.checked) return [part.id];
    // Markdown just as it was stored changes nothing, so there is nothing to check.
    if ("markdown" in part && !part.markdown.checked) {
      const stored = byId.get(part.id)?.block.text;

      return stored !== undefined && sameLines(part.markdown.text, stored) ? [] : [part.id];
    }

    return [];
  });
  const scribe = new Scribe();
  let lastKept = -1;

  // Checked first, and for every part at once, so the person is told of
  // each box still to tick rather than one at a time.
  if (unchecked.length > 0) throw new UncheckedPartsError(unchecked);

  try {
    for (const part of edited.parts) {
      if ("carried" in part) {
        for (const entry of part.carried.entries) {
          if ("kept" in entry) {
            const block = byId.get(entry.kept)?.block;

            if (
              block?.sha256 !== entry.hash ||
              kept.has(entry.kept) ||
              entry.kept <= lastKept
            ) {
              throw new DocumentIntegrityError(
                "Nothing was saved. A change carried over from your draft does not fit the newer version.",
                [entry.kept],
              );
            }
            kept.add(entry.kept);
            lastKept = entry.kept;
          }
          entries.push(entry);
        }
        // Replaced on purpose, as an unlocked part is.
        for (const id of part.carried.covers) if (!kept.has(id)) unlocked.add(id);
        continue;
      }

      const from = "id" in part ? byId.get(part.id) : undefined;

      if ("id" in part && from === undefined) {
        throw new DocumentIntegrityError(
          "Nothing was saved. The editor holds a part this document did not open with.",
          [part.id],
        );
      }
      if ("unlocked" in part) {
        if (!from || from.editable || unlocked.has(part.id) || kept.has(part.id)) {
          throw new DocumentIntegrityError(
            "Nothing was saved. A part shown as unlocked was not a locked part of this document.",
            [part.id],
          );
        }
        if (deleted.has(part.id)) {
          throw new DocumentIntegrityError(
            "Nothing was saved. A part of this document is marked as deleted but is still there.",
            [part.id],
          );
        }
        for (const content of part.unlocked.content) {
          const written = writtenBlock(content, scribe, part.id);

          if (written) entries.push(written);
        }
        unlocked.add(part.id);
        continue;
      }
      if ("markdown" in part) {
        if (!from || from.editable || unlocked.has(part.id) || kept.has(part.id)) {
          throw new DocumentIntegrityError(
            "Nothing was saved. A part edited as Markdown was not a locked part of this document.",
            [part.id],
          );
        }
        if (deleted.has(part.id)) {
          throw new DocumentIntegrityError(
            "Nothing was saved. A part of this document is marked as deleted but is still there.",
            [part.id],
          );
        }
        // Its Markdown is what was stored: the part is kept, byte for byte.
        if (sameLines(part.markdown.text, from.block.text)) {
          entries.push(keptLocked(from, { id: part.id }, { deleted, kept, lastKept }));
          kept.add(from.block.id);
          lastKept = from.block.id;
          continue;
        }
        if (part.markdown.text.trim() === "") {
          throw new DocumentIntegrityError(
            "Nothing was saved. A part you edited as Markdown is empty. Put back the original, or delete the part, then save again.",
            [part.id],
          );
        }
        entries.push({ text: part.markdown.text, markdown: true });
        unlocked.add(part.id);
        continue;
      }
      if (from && !from.editable) {
        entries.push(keptLocked(from, part, { deleted, kept, lastKept }));
        kept.add(from.block.id);
        lastKept = from.block.id;
        continue;
      }
      if (part.content === undefined) {
        throw new DocumentIntegrityError(
          "Nothing was saved. The editor lost the content of a part of this document.",
          from ? [from.block.id] : [],
        );
      }

      const inPlace = from && !kept.has(from.block.id) && from.block.id > lastKept;

      if (from && inPlace && stable(part.content) === stable(from.content)) {
        entries.push(keptFormatted(from));
        kept.add(from.block.id);
        lastKept = from.block.id;
        continue;
      }

      const written = writtenBlock(part.content, scribe, from?.block.id);

      if (written) entries.push(written);
    }
  } finally {
    scribe.destroy();
  }

  for (const each of opened) {
    const id = each.block.id;

    if (!each.editable && !kept.has(id) && !unlocked.has(id) && !deleted.has(id)) {
      throw new DocumentIntegrityError(
        "Nothing was saved. A part of this document that Turva keeps exactly as it is has gone missing.",
        [id],
      );
    }
  }
  assertAscending(entries);

  return entries;
}

/**
 * What the editor holds for a locked block once it is unlocked: its text
 * read by the editor, with any raw HTML and images taken out first, since
 * reading them would build browser elements. What is taken out, and
 * anything else the editor cannot show, is named by `lostWords`.
 *
 * Never empty: a block the editor shows nothing of opens as one empty
 * paragraph, for the person to write in.
 */
export function unlockedContent(text: string): JSONContent[] {
  const scribe = new Scribe();

  try {
    const content = scribe.read(withoutHtmlOrImages(text));

    return content.length > 0 ? content : [{ type: "paragraph" }];
  } finally {
    scribe.destroy();
  }
}

/**
 * The Markdown the editor would write for a locked narrative once it is
 * unlocked: `unlockedContent`, written out.
 */
export function unlockedMarkdown(text: string): string {
  const scribe = new Scribe();

  try {
    scribe.read(withoutHtmlOrImages(text));

    return scribe.write();
  } finally {
    scribe.destroy();
  }
}

/**
 * The words a locked block would lose if it were unlocked.
 *
 * The block's text is read into the editor and written out, and each word
 * of `reading`, the server's reading of the block, that the result no
 * longer holds is named once, in the order it first appears. Formatting
 * is left aside: a word that loses its bold is not lost. A word that
 * appears twice and survives once is lost once, and named.
 */
export function lostWords(text: string, reading: readonly StructureNode[]): string[] {
  let after: StructureNode[];

  try {
    after = structureOf(unlockedMarkdown(text));
  } catch {
    // Nothing could be written out, so every word would be lost.
    after = [];
  }

  const left = new Map<string, number>();

  for (const word of wordsIn(after)) left.set(word, (left.get(word) ?? 0) + 1);

  const lost: string[] = [];

  for (const word of wordsIn(reading)) {
    const count = left.get(word) ?? 0;

    if (count > 0) left.set(word, count - 1);
    else if (!lost.includes(word)) lost.push(word);
  }

  return lost;
}

/** The words of a reading's text, in order. */
function wordsIn(reading: unknown): string[] {
  if (Array.isArray(reading)) return reading.flatMap(wordsIn);
  if (reading === null || typeof reading !== "object") return [];

  return Object.entries(reading).flatMap(([field, value]) =>
    (field === "text" || field === "alt") && typeof value === "string"
      ? (value.match(WORD) ?? [])
      : wordsIn(value),
  );
}

/** A word: letters and numbers, with any apostrophe inside it. */
const WORD = /[\p{L}\p{N}]+(?:['\u2019][\p{L}\p{N}]+)*/gu;

/**
 * The text with its raw HTML and images taken out, so they never reach
 * the editor's reader. A note left as an HTML comment is kept: the editor
 * holds it as text, never as an element.
 */
function withoutHtmlOrImages(text: string): string {
  return htmlOrImagesIn(text).reduce(
    (left, each) => (each ? left.split(each).join("") : left),
    text,
  );
}

/**
 * The source of each image and each piece of raw HTML in a text, other
 * than a note left as an HTML comment. Found by the comparison parser's
 * lexer, which reads text only and builds no browser element.
 */
function htmlOrImagesIn(text: string): string[] {
  const raw: string[] = [];

  void fidelityParser.walkTokens(fidelityParser.lexer(text), (token) => {
    if (token.type === "image") raw.push(token.raw);
    if (token.type === "html" && commentBody(token.raw) === null) raw.push(token.raw.trim());
  });

  return raw;
}

/**
 * What the editor's own document shows, as a reading.
 *
 * `structureOf` reads Markdown with the comparison parser. The editor
 * builds its document with its own reader, and the two can differ. This
 * reads the editor's document itself, so what a person is looking at can
 * be compared with what the file's readers show.
 */
export function shownStructure(content: readonly JSONContent[]): StructureNode[] {
  return content.map(shownBlock);
}

function locked(block: OpenedBlock, reason: LockReason): ClassifiedBlock {
  return { block, editable: false, reason, content: null };
}

/**
 * Prove a text safe to edit against the reading it should have. Returns
 * the editor's node for it, or the reason it is not proven.
 */
function proven(
  text: string,
  expected: StructureNode[],
  scribe: Scribe,
  options: { anyNumberOfBlocks?: boolean } = {},
): JSONContent | LockReason {
  try {
    // Checked first, on the text alone: raw HTML and images are never
    // read into the editor, or even into a reading, since reading them
    // builds browser elements.
    if (htmlOrImagesIn(text).length > 0) return "the two dialects read it differently";

    const reading = structureOf(text);

    if (!holdsOnlyEditorTypes(reading) || !holdsOnlyEditorTypes(expected)) {
      return "the two dialects read it differently";
    }
    if (!sameReading(reading, expected)) return "the two dialects read it differently";

    const content = scribe.read(text);
    const [only] = content;

    if (!options.anyNumberOfBlocks && (content.length !== 1 || !only)) {
      return "the editor shows it differently";
    }
    if (!sameReading(shownStructure(content), expected))
      return "the editor shows it differently";

    const written = scribe.write();

    if (!sameReading(structureOf(written), expected)) return "the editor writes it differently";

    scribe.read(written);
    if (scribe.write() !== written) return "the editor's writing of it does not settle";

    return only ?? { type: "doc", content };
  } catch {
    // A text that cannot be read is locked, never guessed at.
    return "it could not be read";
  }
}

function holdsOnlyEditorTypes(reading: StructureNode[]): boolean {
  return [...typesIn(reading)].every((type) => EDITOR_TYPES.has(type));
}

function readDifferently(text: string): boolean {
  if (READ_DIFFERENTLY.some((pattern) => pattern.test(text))) return true;

  const outsideLinks = text.replace(WHOLE_LINK, " ");
  if (BARE_ADDRESSES.some((pattern) => pattern.test(outsideLinks))) return true;

  let fence: string | null = null;
  let afterBlank = true;
  let startedAsText = false;
  let insideNumberedList = false;
  let lastWasQuote = false;
  let lastWasTableRule = false;

  for (const line of text.split(/\r\n|\n|\r/)) {
    const marker = FENCE.exec(line)?.[1];

    if (fence !== null) {
      // Inside a code sample, indentation is the sample's own.
      const closes =
        marker !== undefined &&
        marker.startsWith(fence.charAt(0)) &&
        marker.length >= fence.length &&
        line.trim() === marker;

      // A line of nothing but spaces: the file's readers empty it.
      if (line !== "" && line.trim() === "") return true;
      if (closes) fence = null;
      continue;
    }
    if (line.trim() === "") {
      // A table with headings and no rows: the file's readers add an
      // empty row, and the editor shows none.
      if (lastWasTableRule) return true;
      afterBlank = true;
      startedAsText = false;
      continue;
    }
    // A quote, a blank line, then another quote. The editor shows two
    // quotes, and the file's readers show one.
    if (afterBlank && lastWasQuote && line.startsWith(">")) return true;
    // A heading written any way but the plain one: no space after the
    // hashes, more than six of them, or hashes closing the line.
    if (line.startsWith("#") && (!PLAIN_HEADING.test(line) || /#\s*$/.test(line))) return true;

    lastWasQuote = line.startsWith(">");
    lastWasTableRule = TABLE_RULE.test(line);

    const item = LIST_ITEM.test(line);
    const number = NUMBERED_ITEM.exec(line)?.[1];

    // A list, or a code sample, straight under a line of text with no
    // blank line between. The editor starts a new block there, and the
    // file's readers carry the paragraph on.
    if (!afterBlank && startedAsText && (item || marker !== undefined)) return true;
    if (afterBlank) startedAsText = !item && marker === undefined;
    // Indentation the editor's dialect counts and the file's readers do
    // not: a list nested by two spaces, or text carried on under an item.
    if (ODDLY_INDENTED.test(line)) return true;
    // A numbered list that does not start at 1: the editor numbers it
    // from where it starts, and the file's readers number it from 1.
    if (number !== undefined && !insideNumberedList && Number(number) !== 1) return true;
    if (number !== undefined) insideNumberedList = true;
    else if (!line.startsWith(" ")) insideNumberedList = false;

    if (marker !== undefined) fence = marker;
    afterBlank = false;
  }

  // A code sample that never closes: the two dialects end it differently.
  return fence !== null || lastWasTableRule;
}

function keptLocked(
  from: ClassifiedBlock,
  part: EditedPart,
  so: { deleted: Set<number>; kept: Set<number>; lastKept: number },
): SaveEntry {
  const id = from.block.id;

  if (
    !("id" in part) ||
    "unlocked" in part ||
    "markdown" in part ||
    part.content !== undefined
  ) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part of this document that Turva keeps exactly as it is was changed.",
      [id],
    );
  }
  if (so.kept.has(id) || id <= so.lastKept) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part of this document that Turva keeps exactly as it is was moved or copied.",
      [id],
    );
  }
  if (so.deleted.has(id)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part of this document is marked as deleted but is still there.",
      [id],
    );
  }

  return { kept: id, hash: from.block.sha256 };
}

function keptFormatted(from: ClassifiedBlock): SaveEntry {
  const shown = shownStructure(from.content ? [from.content] : []);

  // It held when the document opened. Checked again, because a kept
  // block's structure is the server's proof that nothing was edited.
  if (!sameReading(shown, from.block.structure)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part of this document no longer shows what was stored.",
      [from.block.id],
    );
  }

  return { kept: from.block.id, hash: from.block.sha256, structure: normalised(shown) };
}

/**
 * A new or changed block, written out whole. Returns null for an empty
 * paragraph, which is spacing between blocks: nothing is stored for it.
 */
function writtenBlock(edited: JSONContent, scribe: Scribe, from?: number): SaveEntry | null {
  const concerned = from === undefined ? [] : [from];

  if (isEmptyParagraph(edited)) return null;

  // An empty line inside a box or a quote is spacing, as it is between
  // blocks: nothing is stored for it. A box or quote left with nothing
  // in it cannot be stored as it is shown.
  const content = withoutSpacing(edited);

  if (holdsAnEmptyContainer(content)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A box or quote has nothing in it, which cannot be stored as you see it. Type in it or remove it, then save again.",
      concerned,
    );
  }

  const shown = shownStructure([content]);

  if (holdsAnEmptyListItem(shown)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A list has an empty bullet, which cannot be stored as you see it. Type in the bullet or remove it, then save again.",
      concerned,
    );
  }
  if (!holdsOnlyEditorTypes(shown)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part you changed holds formatting Turva cannot store as you see it.",
      concerned,
    );
  }

  let text: string;
  let readBack: StructureNode[];

  try {
    text = scribe.writeBlock(content);
    readBack = structureOf(text);
  } catch {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part you changed could not be written out and checked.",
      concerned,
    );
  }
  if (text.trim() === "" || readBack.length !== 1 || !sameReading(readBack, shown)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part you changed would not be stored as you see it.",
      concerned,
    );
  }
  // The browser's own reading agrees. The file's readers are known to
  // read some forms differently, and a changed block is never sent in one.
  // A callout's first line is the editor's own, so its body is checked.
  const callout = content.type === "callout" ? readCallout(text) : null;
  const checked = callout?.raw === text ? callout.body : text;

  if (readDifferently(checked)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part you changed would not be shown on the published site as you see it.",
      concerned,
    );
  }

  return { text, structure: normalised(shown) };
}

/** The containers whose empty paragraphs are spacing, never stored. */
const SPACED_CONTAINERS = new Set(["callout", "blockquote"]);

function isEmptyParagraph(node: JSONContent): boolean {
  return node.type === "paragraph" && (node.content ?? []).length === 0;
}

/** A node with the empty paragraphs inside its boxes and quotes taken out. */
function withoutSpacing(node: JSONContent): JSONContent {
  if (!node.content) return node;

  const spaced = SPACED_CONTAINERS.has(node.type ?? "");
  const content = node.content
    .filter((child) => !(spaced && isEmptyParagraph(child)))
    .map(withoutSpacing);

  return { ...node, content };
}

function holdsAnEmptyContainer(node: JSONContent): boolean {
  if (SPACED_CONTAINERS.has(node.type ?? "") && (node.content ?? []).length === 0) return true;

  return (node.content ?? []).some(holdsAnEmptyContainer);
}

/**
 * Two texts the same but for their line endings. A text box hands back
 * "\n" for every line ending, and the server writes a part with the
 * document's own, so a difference in them alone is no edit.
 */
export function sameLines(left: string, right: string): boolean {
  const lines = (text: string) => text.replace(/\r\n?/g, "\n");

  return lines(left) === lines(right);
}

function holdsAnEmptyListItem(reading: unknown): boolean {
  if (Array.isArray(reading)) return reading.some(holdsAnEmptyListItem);
  if (reading === null || typeof reading !== "object") return false;

  const node = reading as StructureNode;
  const items = node.type === "list" && Array.isArray(node["items"]) ? node["items"] : [];

  if (items.some((item: { children?: unknown[] }) => (item.children ?? []).length === 0)) {
    return true;
  }

  return Object.values(node).some(holdsAnEmptyListItem);
}

/** Kept blocks are named in the order they are stored, none of them twice. */
function assertAscending(entries: readonly SaveEntry[]): void {
  let last = -1;

  for (const entry of entries) {
    if (!("kept" in entry)) continue;
    if (entry.kept <= last) {
      throw new DocumentIntegrityError(
        "Nothing was saved. The parts of this document are out of order.",
        [entry.kept],
      );
    }
    last = entry.kept;
  }
}

function shownBlock(node: JSONContent): StructureNode {
  const blocks = (): StructureNode[] => (node.content ?? []).map(shownBlock);

  switch (node.type) {
    case "paragraph":
      return { type: "paragraph", children: shownInline(node.content) };
    case "heading":
      return {
        type: "heading",
        level: Number(node.attrs?.["level"]),
        id: null,
        children: shownInline(node.content),
      };
    case "bulletList":
    case "orderedList":
      return shownList(node);
    case "blockquote":
      return { type: "quote", children: blocks() };
    case "codeBlock": {
      const language: unknown = node.attrs?.["language"];

      return {
        type: "code",
        language: typeof language === "string" && language !== "" ? language : null,
        text: (node.content ?? []).map((child) => child.text ?? "").join(""),
      };
    }
    case "horizontalRule":
      return { type: "rule" };
    case "htmlComment":
      return { type: "comment", text: String(node.attrs?.["body"] ?? "") };
    case "callout": {
      const kind = String(node.attrs?.["kind"] ?? "note");
      const collapsible = node.attrs?.["collapsible"] === true;
      const title: unknown = node.attrs?.["title"];

      return {
        type: "admonition",
        kind: kind.toLowerCase(),
        collapsible,
        open: collapsible && node.attrs?.["open"] === true,
        title: [
          { type: "text", text: shownTitle(kind, typeof title === "string" ? title : null) },
        ],
        children: blocks(),
      };
    }
    case "table":
      return shownTable(node);
    default:
      return unknown(node);
  }
}

/** Something with no plain form. It never equals a reading, so it locks or refuses. */
function unknown(node: JSONContent): StructureNode {
  return { type: "unknown", name: node.type ?? "" };
}

function shownList(list: JSONContent): StructureNode {
  const ordered = list.type === "orderedList";
  const loose = isLooseList(list);
  const items = (list.content ?? []).map((item) => ({
    // A tight item shows its text straight in the item. A loose one shows
    // each block of text as a paragraph of its own.
    children: (item.content ?? []).flatMap((block) =>
      !loose && block.type === "paragraph" ? shownInline(block.content) : [shownBlock(block)],
    ),
  }));

  return ordered
    ? { type: "list", ordered, start: startOf(list), items }
    : { type: "list", ordered, items };
}

function shownTable(table: JSONContent): StructureNode {
  const [head, ...body] = table.content ?? [];
  const isRowOf = (row: JSONContent | undefined, cell: string): boolean =>
    row?.type === "tableRow" && (row.content ?? []).every((each) => each.type === cell);
  const cells = (row: JSONContent): StructureNode[][] | null => {
    const shown: StructureNode[][] = [];

    for (const cell of row.content ?? []) {
      const [only, ...more] = cell.content ?? [];

      // A cell holds one line of text. Anything more has no Markdown form.
      if (!only || only.type !== "paragraph" || more.length > 0) return null;
      if (
        Number(cell.attrs?.["colspan"] ?? 1) !== 1 ||
        Number(cell.attrs?.["rowspan"] ?? 1) !== 1
      ) {
        return null;
      }
      shown.push(shownInline(only.content));
    }

    return shown;
  };
  const align = (row: JSONContent): (string | null)[] =>
    (row.content ?? []).map((cell) => {
      const side: unknown = cell.attrs?.["align"];

      return side === "left" || side === "center" || side === "right" ? side : null;
    });

  if (
    !head ||
    !isRowOf(head, "tableHeader") ||
    !body.every((row) => isRowOf(row, "tableCell"))
  ) {
    return unknown(table);
  }

  const header = cells(head);
  const rows = body.map(cells);

  if (!header || rows.some((row) => row === null)) return unknown(table);
  // Every row is aligned as the header is: Markdown sets it once, per column.
  if (body.some((row) => stable(align(row)) !== stable(align(head)))) return unknown(table);

  return {
    type: "table",
    align: align(head),
    header,
    rows: rows.filter((row): row is StructureNode[][] => row !== null),
  };
}

function shownInline(content: JSONContent[] | undefined): StructureNode[] {
  return (content ?? []).map((node) => {
    if (node.type === "hardBreak") return { type: "break" };
    if (node.type !== "text") return unknown(node);

    let shown: StructureNode = { type: "text", text: node.text ?? "" };

    for (const mark of node.marks ?? []) {
      if (mark.type === "code") {
        shown = { type: "inline_code", text: node.text ?? "" };
      } else if (mark.type === "italic" || mark.type === "bold") {
        shown = { type: mark.type === "italic" ? "emphasis" : "strong", children: [shown] };
      } else if (mark.type === "link") {
        const title: unknown = mark.attrs?.["title"];

        shown = {
          type: "link",
          href: String(mark.attrs?.["href"] ?? ""),
          children: [shown],
          ...(typeof title === "string" && title !== "" ? { title } : {}),
        };
      } else {
        // Formatting with no plain form, such as struck-through text.
        shown = { type: "unknown", name: mark.type, children: [shown] };
      }
    }

    return shown;
  });
}

/**
 * An editor nobody sees, for reading Markdown into the editor's own
 * document and writing it back out.
 */
class Scribe {
  private editor: Editor | null = null;

  /** Read Markdown into the editor, and return the blocks it now holds. */
  read(markdown: string): JSONContent[] {
    this.open(markdown, "markdown");

    return this.editor?.getJSON().content ?? [];
  }

  /** Write out what the editor holds. */
  write(): string {
    if (!this.editor) throw new Error("Nothing has been read");

    return this.editor.getMarkdown();
  }

  /** Write one block of the editor's document out as Markdown. */
  writeBlock(content: JSONContent): string {
    this.open({ type: "doc", content: [content] }, "json");

    return this.write();
  }

  destroy(): void {
    this.editor?.destroy();
    this.editor = null;
  }

  private open(content: string | JSONContent, contentType: "markdown" | "json"): void {
    // A fresh editor each time: nothing of one block can leak into the next.
    this.destroy();
    this.editor = new Editor({
      extensions: markdownEditorExtensions(),
      content,
      contentType,
    });
  }
}
