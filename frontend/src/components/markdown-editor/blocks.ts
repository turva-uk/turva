/**
 * The browser's checks on a document edited block by block.
 *
 * The server splits a document into blocks and says which ones an editor
 * may change. This module adds the browser's half of the proof, and builds
 * the request a save sends.
 *
 * - `classifyBlocks` decides, as a document opens, which blocks open as
 *   formatted text. The rest are locked and kept exactly as they are.
 * - `buildSave` turns what the editor holds into the entries a save sends:
 *   the blocks left alone, by name, and the text of the ones that changed.
 * - `unlockedContent` and `lostWords` open a locked block in the editor
 *   when the person asks to, and say which words that would lose.
 *
 * The rule throughout: a block is locked unless it is proven safe, and a
 * save that cannot be proven right is refused with `DocumentIntegrityError`.
 * Nothing here ever falls back to rewriting a whole document.
 */

import { decodeHtmlEntities, Editor, type JSONContent } from "@tiptap/core";

import { isLooseList, markdownEditorExtensions, startOf } from "./extensions";
import { commentBody } from "./htmlComment";
import {
  fidelityParser,
  isInlineNode,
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
  /**
   * The message itself says how to put it right, such as "Type in the
   * bullet or remove it", so the alert adds no general advice after it.
   */
  readonly saysWhatToDo: boolean;

  constructor(
    message: string,
    blocks: readonly number[] = [],
    { saysWhatToDo = false }: { saysWhatToDo?: boolean } = {},
  ) {
    super(message);
    this.name = "DocumentIntegrityError";
    this.blocks = blocks;
    this.saysWhatToDo = saysWhatToDo;
  }
}

/** For a refusal whose message says how to put it right. */
const SAYS_WHAT_TO_DO = { saysWhatToDo: true };

/**
 * A save refused because a part the person unlocked has not been ticked
 * as checked. It is not a fault in the document: the editor shows an error
 * beside each box named, rather than the loud failure.
 */
export class UncheckedPartsError extends DocumentIntegrityError {
  constructor(blocks: readonly number[]) {
    super(
      'Nothing was saved. Tick "I have checked this part" for each part you unlocked, then save again.',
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
  /**
   * Whether the safety file's own site shows underline and strikethrough,
   * so a changed part is read as it is there.
   */
  marks?: boolean;
  /**
   * Whether the safety file's own site draws a callout as a box, so a
   * changed part holding `!!! note` is read as it is there. True when not
   * said, as for every file made before 21 December 2026.
   */
  callouts?: boolean;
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
   * A locked block's stored text, sent as text because the newer version
   * after a conflict no longer holds it. Nobody can edit a locked block's
   * text, so it carries no structure: the server reads it, and the page
   * then shows what was stored.
   */
  | { text: string; markdown: true };

/**
 * The node types a formatted block may hold: what a person can make in
 * the editor, with a toolbar button or a typing shortcut. The same list as
 * `EDITOR_TYPES` in `app/safetyfiles/blocks.py`, and a server test fails
 * when the two differ. Anything else, such as a callout, a code sample, a
 * note left as an HTML comment, raw HTML or an image, is never loaded into
 * the editor: a person only edits what they could have made.
 */
const EDITOR_TYPES = new Set([
  "paragraph",
  "heading",
  "list",
  "table",
  "quote",
  "rule",
  "text",
  "emphasis",
  "strong",
  "link",
  "inline_code",
  "break",
]);

/**
 * What the editor also makes where the safety file's own site shows
 * underline and strikethrough, and only there. The same list as
 * `MARK_TYPES` in `app/safetyfiles/blocks.py`.
 */
const MARK_TYPES = new Set(["underline", "strike"]);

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
 * A callout's marker. Nobody can make a callout in the editor, so a part
 * holding one opens locked, and a changed part never holds one: the editor
 * stores three marks typed at the start of a line as typed. This is the
 * last check, should one ever reach a save.
 */
const CALLOUT = /^ *(!!!|\?\?\?)/m;

/**
 * Why the PDF or the safety file's website would show a line differently,
 * where Turva can say so plainly, with how to put it right. A line with no
 * cause gets the general advice instead.
 */
type SiteCause =
  | "attributes"
  | "footnote"
  | "definition"
  | "callout"
  | "numbered-bracket"
  | "end-backslash"
  | "bare-address"
  | "heading"
  | "unread-escape";

/** A pattern the file's readers read differently, and the cause it shows, if any. */
interface SitePattern {
  pattern: RegExp;
  cause?: SiteCause;
  /** Looked for only outside code, which every reader shows as typed. */
  outsideCode?: true;
}

/** A line shown differently outside the editor, and why, where known. */
interface SiteDifference {
  /** The line as written in Markdown. */
  line: string;
  cause?: SiteCause;
  /** The text in the line that the cause is about. */
  found?: string;
}

const READ_DIFFERENTLY: SitePattern[] = [
  // A tab. The file's readers turn it into spaces before reading.
  { pattern: /\t/ },
  // A content tab.
  { pattern: /^ *===/m },
  // A callout, or a collapsible one. See `CALLOUT`.
  { pattern: CALLOUT, cause: "callout" },
  // An attribute list, such as `{: .wide }` or `{ #scope }`. A bracket
  // after an odd number of backslashes is escaped, and every reader shows
  // it as typed: the editor writes each `{` typed as words that way. Code
  // is left out, so somebody can write about styling in a code sample.
  {
    pattern: /(?<=(?:^|[^\\])(?:\\\\)*)\{\s*[:.#][^{}\r\n]*\}/,
    cause: "attributes",
    outsideCode: true,
  },
  // A footnote, and an abbreviation's meaning, which opens a line. A
  // bold or italic link also holds `*[`, and is read alike by everyone.
  { pattern: /\[\^/, cause: "footnote" },
  { pattern: /^ {0,3}\*\[[^\]\r\n]*\]:/m, cause: "definition" },
  // A link defined away from where it is used. The two dialects disagree
  // about which definitions count, and which one wins.
  { pattern: /^ {0,3}\[[^\]\r\n]*\]:/m, cause: "definition" },
  // A numbered list written `1)`, which the file's readers show as text.
  { pattern: /^ *\d+\)[ ]/m, cause: "numbered-bracket" },
  // A lone backslash at the end of a line, outside code: a line break to
  // the editor, and a backslash to the file's readers. Only an odd number counts: the
  // editor writes each backslash typed as two, which everyone reads as one.
  // Inside code every reader shows a backslash as typed, so a code sample
  // may end a line with one, as a folder path does.
  { pattern: /(?<!\\)(?:\\\\)*\\$/m, cause: "end-backslash", outsideCode: true },
  // A backslash before a character Python-Markdown has no escape for, such
  // as `\~`. The editor's reader shows the character alone, and Turva's and
  // the PDF's show the backslash too. The editor writes no such escape, as
  // `extensions.test.ts` checks against `escaped-characters.json`, so this
  // names the line if a later library starts to. A backslash typed as words
  // is written as two, which every reader shows as one.
  {
    pattern: /(?<=(?:^|[^\\])(?:\\\\)*)\\["$%&',/:;<=?@^~]/,
    cause: "unread-escape",
    outsideCode: true,
  },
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
  /** Each kind of character nobody can see that was taken out, once, in the list's order. */
  removedInvisible: string[];
}

/**
 * Make pasted text ready for the editor. A tab becomes four spaces, since
 * the file's readers turn it into spaces and a save of one is refused, and
 * each character nobody can see is taken out.
 */
export function cleanedForPaste(text: string): CleanedPaste {
  const characters = [...text];
  const visible = characters
    .filter((character) => !(character in INVISIBLE_CHARACTERS))
    .join("");

  return {
    text: visible.replace(/\t/g, "    "),
    removedInvisible: inListOrder(
      characters.filter((character) => character in INVISIBLE_CHARACTERS),
    ),
  };
}

/** Characters from `INVISIBLE_CHARACTERS`, each once, in the list's order. */
export function inListOrder(characters: Iterable<string>): string[] {
  const found = new Set(characters);

  return Object.keys(INVISIBLE_CHARACTERS).filter((character) => found.has(character));
}

/**
 * The characters nobody can see that only take up no room. Every other one
 * in `INVISIBLE_CHARACTERS` controls the direction text runs in, so taking
 * it out can change the order the words are shown in.
 */
const WITHOUT_WIDTH = new Set(["\u200b", "\u2060", "\ufeff"]);

/** A character's name for a person, such as "a zero-width space", without its code. */
function namedForAPerson(character: string): string {
  const name = (INVISIBLE_CHARACTERS[character] ?? "character").replace(
    / \(U\+[0-9A-F]+\)$/,
    "",
  );

  return `${/^[AEIOU]/i.test(name) ? "an" : "a"} ${name}`;
}

/** Words joined as a person would list them: "a, b and c". */
function listed(words: readonly string[]): string {
  if (words.length < 2) return words.join("");

  return `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;
}

/**
 * The notice after a paste that took out characters nobody can see, naming
 * each kind, or null when none was taken out. Taking out one that only
 * takes no room changes nothing a person can see, and the notice says so.
 * Taking out one that controls text direction can change the order the
 * words are shown in, so the notice asks the person to check them instead.
 */
export function invisibleNotice(removed: readonly string[]): string | null {
  if (removed.length === 0) return null;

  const names = removed.map(namedForAPerson);
  const named = names[0] ?? "";
  const opening =
    names.length === 1
      ? `${named.charAt(0).toUpperCase()}${named.slice(1)}, which cannot be seen, was taken out of what you pasted.`
      : `Characters that cannot be seen were taken out of what you pasted: ${listed(names)}.`;
  const directions = removed.filter((character) => !WITHOUT_WIDTH.has(character)).length;

  if (directions === 0) return `${opening} Nothing you can see has changed.`;

  const which =
    names.length === 1 ? "It changes" : directions === 1 ? "One changes" : "Some change";

  return `${opening} ${which} the order text is shown in, so check the words read as you expect.`;
}

/** A line indented by anything but a multiple of four spaces. */
const ODDLY_INDENTED = /^(?: {4})* {1,3}[^ ]/;
const LIST_ITEM = /^ *(?:[-*+]|\d+[.)])(?: |$)/;
/** A numbered list item, for finding a list that does not start at 1. */
const NUMBERED_ITEM = /^ *(\d+)\.(?: |$)/;
const FENCE = /^ *(`{3,}|~{3,})/;
/**
 * Code within a line: a run of backticks, then the same run again. A
 * backtick after a backslash is the character alone.
 */
const CODE_SPAN = /(?<![`\\])(`+)(?!`)[^\r\n]*?(?<!`)\1(?!`)/g;

/** Whether a fence's marker, on its own line, closes the code sample `fence` opened. */
function closesFence(line: string, marker: string | undefined, fence: string): boolean {
  return (
    marker !== undefined &&
    marker.startsWith(fence.charAt(0)) &&
    marker.length >= fence.length &&
    line.trim() === marker
  );
}

/** For each line, whether it is inside a code sample, its closing fence included. */
function insideCodeSamples(lines: string[]): boolean[] {
  let fence: string | null = null;

  return lines.map((line) => {
    const marker = FENCE.exec(line)?.[1];

    if (fence === null) {
      if (marker !== undefined) fence = marker;
      return false;
    }
    if (closesFence(line, marker, fence)) fence = null;

    return true;
  });
}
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
export function classifyBlocks(
  blocks: readonly OpenedBlock[],
  marks = false,
  callouts = true,
): ClassifiedBlock[] {
  const scribe = new Scribe(marks, callouts);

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
  const unchecked = edited.parts.flatMap((part) =>
    "unlocked" in part && !part.unlocked.checked ? [part.id] : [],
  );
  const scribe = new Scribe(edited.marks ?? false, edited.callouts ?? true);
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
 * The editor's own node for one part, as a card draws it beside the
 * document, or null when the editor would lock the part.
 *
 * Proven as a document's part is when it opens, against the reading the
 * editor's dialect gives the text, since a card shows the person's own
 * draft, which the server has never read. Raw HTML and images are found on
 * the text alone first, and never read. A part this returns null for is
 * shown as its source, never half drawn.
 */
export function cardContent(text: string, marks = false, callouts = true): JSONContent | null {
  if (htmlOrImagesIn(text).length > 0) return null;

  const scribe = new Scribe(marks, callouts);

  try {
    const verdict = proven(text, scribe.reading(text), scribe);

    return typeof verdict === "string" ? null : verdict;
  } catch {
    // A text that cannot be read is shown as its source, never guessed at.
    return null;
  } finally {
    scribe.destroy();
  }
}

/**
 * What the editor holds for a locked block once it is unlocked.
 *
 * Usually its text read by the editor, with any raw HTML and images taken
 * out first, since reading them would build browser elements. When that
 * loses words and `reading`, the server's reading of the block, is given,
 * its words are copied from the reading instead, as plain paragraphs,
 * wherever that keeps more of them: so a `<div>` round a sentence opens
 * as the sentence. Anything still lost is named by `lostWords`.
 *
 * A block holding something nobody can make in the editor, such as a
 * callout, a code sample or a note left as an HTML comment, always opens
 * as the words copied from its reading, so the person only ever edits
 * what they could have made. A note's words are not copied, since the
 * published page never shows them, so `lostWords` names them.
 *
 * Never empty: a block the editor shows nothing of opens as one empty
 * paragraph, for the person to write in.
 */
export function unlockedContent(
  text: string,
  reading?: readonly StructureNode[],
  marks = false,
  callouts = true,
): JSONContent[] {
  const scribe = new Scribe(marks, callouts);

  try {
    const { content } = unlockedOpening(text, reading, scribe);

    return content.length > 0 ? content : [{ type: "paragraph" }];
  } finally {
    scribe.destroy();
  }
}

/**
 * The Markdown the editor would write for a locked block once it is
 * unlocked: `unlockedContent`, written out.
 */
export function unlockedMarkdown(
  text: string,
  reading?: readonly StructureNode[],
  marks = false,
  callouts = true,
): string {
  const scribe = new Scribe(marks, callouts);

  try {
    return unlockedOpening(text, reading, scribe).markdown;
  } finally {
    scribe.destroy();
  }
}

/** What unlocking a block opens, and the Markdown the editor writes for it. */
function unlockedOpening(
  text: string,
  reading: readonly StructureNode[] | undefined,
  scribe: Scribe,
): { content: JSONContent[]; markdown: string } {
  if (reading !== undefined && holdsWhatNobodyMakes(text, reading)) {
    const words = copiedWords(reading);

    return { content: words, markdown: scribe.writeContent(words) };
  }

  const content = scribe.read(withoutHtmlOrImages(text));
  const read = { content, markdown: scribe.write() };

  // Only raw HTML and images are taken out before reading, so only they
  // can leave words that a copy from the reading would keep.
  if (reading === undefined || htmlOrImagesIn(text).length === 0) return read;

  const copied = copiedWords(reading);

  if (copied.length === 0) return read;

  const copy = { content: copied, markdown: scribe.writeContent(copied) };

  // The editor's own reading keeps formatting too, so it wins a tie.
  return wordsMissing(copy.markdown, reading, scribe.marks, scribe.callouts).length <
    wordsMissing(read.markdown, reading, scribe.marks, scribe.callouts).length
    ? copy
    : read;
}

/** Elements whose text a browser never shows on the page. */
const UNSHOWN_TAGS = new Set(["noscript", "script", "style", "template"]);

/** Whether a browser shows an element's text: not a script's, nor a hidden element's. */
function shownElement(node: StructureNode): boolean {
  const attrs = node["attrs"];
  const hidden = attrs !== null && typeof attrs === "object" && "hidden" in attrs;

  return !UNSHOWN_TAGS.has(String(node["tag"])) && !hidden;
}

/**
 * The words of a reading as plain paragraphs, one for each block of text
 * it holds, and one for each line of a code sample, with no formatting. Only text is copied, as data, never as
 * HTML: never an attribute, an image's description, a note left as an
 * HTML comment, the text of a script or a style, or a hidden element's.
 */
function copiedWords(reading: readonly StructureNode[]): JSONContent[] {
  const paragraphs: string[] = [];
  let line = "";

  const finishLine = (): void => {
    const words = line.replace(/\s+/g, " ").trim();

    if (words) paragraphs.push(words);
    line = "";
  };

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      // An array inside an array is a table's row or cell: each is a line.
      for (const each of value) {
        visit(each);
        if (Array.isArray(each)) finishLine();
      }

      return;
    }
    if (value === null || typeof value !== "object") return;

    const node = value as StructureNode;

    if (node.type === "text" || node.type === "inline_code") {
      line += String(node["text"] ?? "");

      return;
    }
    if (node.type === "break") {
      line += " ";

      return;
    }
    if (node.type === "code") {
      // A code sample's words are kept, each of its lines as a line.
      finishLine();
      for (const each of String(node["text"] ?? "").split("\n")) {
        line = each;
        finishLine();
      }

      return;
    }
    if (["image", "comment", "raw"].includes(node.type)) return;
    if (node.type === "element" && !shownElement(node)) return;

    const block = !isInlineNode(node);

    if (block) finishLine();
    for (const [field, child] of Object.entries(node)) {
      if (field !== "attrs") visit(child);
    }
    if (block) finishLine();
  };

  visit(reading);
  finishLine();

  return paragraphs.map((words) => ({
    type: "paragraph",
    content: [{ type: "text", text: words }],
  }));
}

/**
 * The words a locked block would lose if it were unlocked.
 *
 * The block is opened as unlocking opens it, and written out, and each word
 * of `reading`, the server's reading of the block, that the result no
 * longer holds is named once, in the order it first appears. Formatting
 * is left aside: a word that loses its bold is not lost. A word that
 * appears twice and survives once is lost once, and named.
 */
export function lostWords(
  text: string,
  reading: readonly StructureNode[],
  marks = false,
  callouts = true,
): string[] {
  let written: string | null;

  try {
    written = unlockedMarkdown(text, reading, marks, callouts);
  } catch {
    // Nothing could be written out, so every word would be lost.
    written = null;
  }

  return wordsMissing(written, reading, marks, callouts);
}

/** The words of `reading` that `written`, read again, no longer holds. */
function wordsMissing(
  written: string | null,
  reading: readonly StructureNode[],
  marks: boolean,
  callouts: boolean,
): string[] {
  let after: StructureNode[];

  try {
    after = written === null ? [] : structureOf(written, marks, callouts);
  } catch {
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
 * the editor's reader. A note left as an HTML comment is not raw HTML: a
 * text holding one never reaches the editor's reader either, as
 * `holdsWhatNobodyMakes` finds it first.
 */
function withoutHtmlOrImages(text: string): string {
  return htmlOrImagesIn(text).reduce(
    (left, each) => (each ? left.split(each).join("") : left),
    text,
  );
}

/** What the server's reading calls what nobody can make in the editor. */
const NOBODY_MAKES = ["admonition", "code", "comment"];

/**
 * Whether a text holds something nobody can make in the editor: a callout,
 * a code sample or a note left as an HTML comment. Found in the server's
 * reading of it, or by the comparison parser's lexer, which reads text only
 * and builds no browser element, so one that either reader finds counts.
 */
function holdsWhatNobodyMakes(text: string, reading: readonly StructureNode[]): boolean {
  const types = typesIn(reading);

  if (NOBODY_MAKES.some((type) => types.has(type))) return true;

  let found = false;

  void fidelityParser.walkTokens(fidelityParser.lexer(text), (token) => {
    if (token.type === "callout" || token.type === "code") found = true;
    if (token.type === "html" && commentBody(token.raw) !== null) found = true;
  });

  return found;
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
): JSONContent | LockReason {
  try {
    // Checked first, on the text alone: raw HTML and images are never
    // read into the editor, or even into a reading, since reading them
    // builds browser elements.
    if (htmlOrImagesIn(text).length > 0) return "the two dialects read it differently";

    const reading = scribe.reading(text);

    if (
      !holdsOnlyEditorTypes(reading, scribe.marks) ||
      !holdsOnlyEditorTypes(expected, scribe.marks)
    ) {
      return "the two dialects read it differently";
    }
    if (!sameReading(reading, expected)) return "the two dialects read it differently";

    const content = scribe.read(text);
    const [only] = content;

    if (content.length !== 1 || !only) return "the editor shows it differently";
    if (!sameReading(shownStructure(content), expected))
      return "the editor shows it differently";

    const written = scribe.write();

    if (!sameReading(scribe.reading(written), expected)) {
      return "the editor writes it differently";
    }

    scribe.read(written);
    if (scribe.write() !== written) return "the editor's writing of it does not settle";

    return only;
  } catch {
    // A text that cannot be read is locked, never guessed at.
    return "it could not be read";
  }
}

function holdsOnlyEditorTypes(reading: StructureNode[], marks: boolean): boolean {
  return [...typesIn(reading)].every(
    (type) => EDITOR_TYPES.has(type) || (marks && MARK_TYPES.has(type)),
  );
}

function differenceOnTheSite(text: string): SiteDifference | null {
  const lines = text.split(/\r\n|\n|\r/);
  const inCode = insideCodeSamples(lines);

  // Every pattern holds within one line, so each is looked for line by line.
  for (const [index, line] of lines.entries()) {
    for (const { pattern, cause, outsideCode } of READ_DIFFERENTLY) {
      if (outsideCode === true && inCode[index] === true) continue;

      const searched = outsideCode === true ? line.replace(CODE_SPAN, " ") : line;
      const found = pattern.exec(searched)?.[0];

      if (found !== undefined) return { line, cause, found: found.trim() };
    }

    const outsideLinks = line.replace(WHOLE_LINK, " ");

    for (const pattern of BARE_ADDRESSES) {
      const found = pattern.exec(outsideLinks)?.[0];

      if (found !== undefined) return { line, cause: "bare-address", found };
    }
  }

  let fence: string | null = null;
  let afterBlank = true;
  let startedAsText = false;
  let insideNumberedList = false;
  let lastWasQuote = false;
  let lastWasTableRule = false;
  let lastLine = "";

  let fenceLine = "";

  for (const line of lines) {
    const marker = FENCE.exec(line)?.[1];

    if (fence !== null) {
      // Inside a code sample, indentation is the sample's own.
      const closes = closesFence(line, marker, fence);

      // A line of nothing but spaces: the file's readers empty it.
      if (line !== "" && line.trim() === "") return { line: fenceLine };
      if (closes) fence = null;
      continue;
    }
    if (line.trim() === "") {
      // A table with headings and no rows: the file's readers add an
      // empty row, and the editor shows none.
      if (lastWasTableRule) return { line: lastLine };
      afterBlank = true;
      startedAsText = false;
      continue;
    }
    // A quote, a blank line, then another quote. The editor shows two
    // quotes, and the file's readers show one.
    if (afterBlank && lastWasQuote && line.startsWith(">")) return { line };
    // A heading written any way but the plain one: no space after the
    // hashes, more than six of them, or hashes closing the line.
    if (line.startsWith("#") && (!PLAIN_HEADING.test(line) || /#\s*$/.test(line))) {
      return { line, cause: "heading" };
    }

    lastWasQuote = line.startsWith(">");
    lastWasTableRule = TABLE_RULE.test(line);

    const item = LIST_ITEM.test(line);
    const number = NUMBERED_ITEM.exec(line)?.[1];

    // A list, or a code sample, straight under a line of text with no
    // blank line between. The editor starts a new block there, and the
    // file's readers carry the paragraph on.
    if (!afterBlank && startedAsText && (item || marker !== undefined)) return { line };
    if (afterBlank) startedAsText = !item && marker === undefined;
    // Indentation the editor's dialect counts and the file's readers do
    // not: a list nested by two spaces, or text carried on under an item.
    if (ODDLY_INDENTED.test(line)) return { line };
    // A numbered list that does not start at 1: the editor numbers it
    // from where it starts, and the file's readers number it from 1.
    if (number !== undefined && !insideNumberedList && Number(number) !== 1) return { line };
    if (number !== undefined) insideNumberedList = true;
    else if (!line.startsWith(" ")) insideNumberedList = false;

    if (marker !== undefined) {
      fence = marker;
      fenceLine = line;
    }
    afterBlank = false;
    lastLine = line;
  }

  // A code sample that never closes: the two dialects end it differently.
  if (fence !== null) return { line: fenceLine };
  if (lastWasTableRule) return { line: lastLine };

  return null;
}

function keptLocked(
  from: ClassifiedBlock,
  part: EditedPart,
  so: { deleted: Set<number>; kept: Set<number>; lastKept: number },
): SaveEntry {
  const id = from.block.id;

  if (!("id" in part) || "unlocked" in part || part.content !== undefined) {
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

  // An empty line inside a quote is spacing, as it is between blocks:
  // nothing is stored for it. A quote left with nothing in it cannot be
  // stored as it is shown.
  const content = withoutSpacing(edited);

  if (holdsAnEmptyContainer(content)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A quote has nothing in it, which cannot be stored as you see it. Type in it or remove it, then save again.",
      concerned,
      SAYS_WHAT_TO_DO,
    );
  }

  const shown = shownStructure([content]);

  if (holdsAnEmptyListItem(shown)) {
    throw new DocumentIntegrityError(
      "Nothing was saved. A list has an empty bullet, which cannot be stored as you see it. Type in the bullet or remove it, then save again.",
      concerned,
      SAYS_WHAT_TO_DO,
    );
  }
  if (!holdsOnlyEditorTypes(shown, scribe.marks)) {
    throw new DocumentIntegrityError(
      `Nothing was saved. ${thePart(content)} holds formatting Turva cannot store as you see it.`,
      concerned,
    );
  }

  const indented = lineStartingWithSpace(content);

  if (indented !== null) {
    throw new DocumentIntegrityError(indentedLineMessage(indented), concerned, SAYS_WHAT_TO_DO);
  }

  let text: string;
  let readBack: StructureNode[];

  try {
    text = scribe.writeBlock(content);
    readBack = scribe.reading(text);
  } catch {
    throw new DocumentIntegrityError(
      "Nothing was saved. A part you changed could not be written out and checked.",
      concerned,
    );
  }
  if (text.trim() === "" || readBack.length !== 1 || !sameReading(readBack, shown)) {
    throw new DocumentIntegrityError(
      `Nothing was saved. ${thePart(content)} would not be stored as you see it.`,
      concerned,
    );
  }
  // The browser's own reading agrees. The file's readers are known to
  // read some forms differently, and a changed block is never sent in one.
  const difference = differenceOnTheSite(text);

  if (difference !== null) {
    const { message, saysWhatToDo } = siteDifferenceMessage(difference);

    throw new DocumentIntegrityError(message, concerned, { saysWhatToDo });
  }

  return { text, structure: normalised(shown) };
}

/** Where spaces at the start of a line are kept, or never shown at all. */
const UNINDENTED = new Set(["tableCell", "tableHeader"]);

/** The most of a line the message quotes, so it stays short. */
const QUOTED_LENGTH = 40;

/**
 * The text of the first line, in a changed part, that starts with spaces
 * or a tab, or null when none does. The PDF drops them, and
 * four spaces make a code sample, so the line would not look as it does
 * in the editor. A non-breaking space, which often comes with text pasted
 * from Word, counts as a space: the PDF drops it too. A code sample's own lines are left alone, and so is a
 * table cell, whose padding takes the spaces in and shows the cell as it is.
 */
function lineStartingWithSpace(node: JSONContent): string | null {
  if (UNINDENTED.has(node.type ?? "")) return null;

  const children = node.content ?? [];

  for (const [index, child] of children.entries()) {
    const atLineStart = index === 0 || children[index - 1]?.type === "hardBreak";
    const text = child.text ?? "";

    if (child.type === "text" && atLineStart && /^[ \t\u00a0]/.test(text)) return text;

    const found = lineStartingWithSpace(child);

    if (found !== null) return found;
  }

  return null;
}

/** Words quoted in a message, in curly quotes, shortened when long. */
function quoted(words: string): string {
  // Counted in characters, so an emoji is never cut in half.
  const characters = Array.from(words.trim());
  const short =
    characters.length > QUOTED_LENGTH
      ? `${characters.slice(0, QUOTED_LENGTH).join("").trimEnd()}…`
      : characters.join("");

  // Curly quotes, so they stand apart from any straight ones in the words.
  return `\u201c${short}\u201d`;
}

/** "The line ..." for a line with words in it, or "A line you changed". */
function theLine(words: string): string {
  return words.trim() === "" ? "A line you changed" : `The line ${quoted(words)}`;
}

/**
 * Says which line starts with spaces, and what to use to indent instead.
 * The PDF would not show the spaces, so they are not allowed.
 */
function indentedLineMessage(line: string): string {
  return `Nothing was saved. ${theLine(line)} starts with spaces or a tab. Safety files do not allow this. To indent or set text apart, use a list, a quote or a table.`;
}

/**
 * A line of Markdown as the person typed it: its escapes taken out, and
 * any quote or list marker in front of it, which the editor shows as a
 * box or a bullet rather than as text.
 */
function asTyped(line: string, cause?: SiteCause): string {
  const unescaped = decodeHtmlEntities(line.replace(/\\([!-/:-@[-`{-~])/g, "$1"));

  // A heading's hashes and a numbered line's bracket are what is wrong
  // with it, so they stay.
  if (cause === "heading" || cause === "numbered-bracket") return unescaped.trim();

  return unescaped.replace(/^\s*(?:>\s?)*(?:[-*+]\s+|\d+\.\s+)?/, "").trim();
}

/** What to tell the person about a line shown differently outside the editor. */
function siteDifferenceMessage({ line, cause, found = "" }: SiteDifference): {
  message: string;
  saysWhatToDo: boolean;
} {
  const which = theLine(asTyped(line, cause));
  const said = (reason: string) => ({
    message: `Nothing was saved. ${which} ${reason}`,
    saysWhatToDo: true,
  });

  switch (cause) {
    case "attributes":
      return said(
        `holds ${quoted(found)}, which can be read as styling and hidden. To show it as typed, put a backslash before the first curly bracket, as ${quoted("\\{")}, or remove the brackets.`,
      );
    case "footnote":
      return said(
        `holds ${quoted("[^")}, which can be read as a footnote, and Turva cannot check a footnote changed here. Remove the ^, or put back the original text.`,
      );
    case "definition":
      return said(
        "starts with words in square brackets and a colon, which can be read as a definition and hidden. Put a word before the square bracket.",
      );
    case "callout":
      return said(
        `starts with ${quoted(found)}, which the PDF treats as the start of a box. Put a word before them, or take them out.`,
      );
    case "numbered-bracket":
      return said(
        "starts with a number and a bracket, which the PDF shows as plain text. Use the numbered list button instead.",
      );
    case "end-backslash":
      return said(
        "ends with a backslash, which Turva cannot store safely at the end of a line. Remove it, or put a word after it.",
      );
    case "bare-address":
      return said(
        `holds the address ${quoted(found)} written out, which the PDF shows as plain text. Make it a link with the link button.`,
      );
    case "heading":
      return said(
        "starts with #, which the PDF treats as a heading. Put a word before the #, or use the heading buttons for a heading.",
      );
    case "unread-escape":
      return said(
        `holds ${quoted(found.slice(1))}, which Turva cannot store as you see it. Remove it, or put back the original text.`,
      );
    case undefined:
      return {
        message: `Nothing was saved. ${which} would not be shown everywhere as you see it.`,
        saysWhatToDo: false,
      };
  }
}

/**
 * The first words of a changed part as the person sees them, so a
 * refusal can say which part it means.
 */
function firstWords(node: JSONContent): string {
  if (node.type === "text") return node.text ?? "";

  for (const child of node.content ?? []) {
    const words = firstWords(child);

    if (words.trim() !== "") return words;
  }

  return "";
}

/** "The part starting ..." for a part with words in it, or "A part you changed". */
function thePart(node: JSONContent): string {
  const words = firstWords(node);

  return words.trim() === "" ? "A part you changed" : `The part starting ${quoted(words)}`;
}

/** The containers whose empty paragraphs are spacing, never stored. */
const SPACED_CONTAINERS = new Set(["blockquote"]);

function isEmptyParagraph(node: JSONContent): boolean {
  return node.type === "paragraph" && (node.content ?? []).length === 0;
}

/** A node with the empty paragraphs inside its quotes taken out. */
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
    case "horizontalRule":
      return { type: "rule" };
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
      } else if (mark.type === "underline" || mark.type === "strike") {
        // As the readers keep them: a plain element with no attribute.
        const tag = mark.type === "underline" ? "ins" : "del";

        shown = { type: "element", tag, attrs: {}, children: [shown] };
      } else if (mark.type === "link") {
        const title: unknown = mark.attrs?.["title"];

        shown = {
          type: "link",
          href: String(mark.attrs?.["href"] ?? ""),
          children: [shown],
          ...(typeof title === "string" && title !== "" ? { title } : {}),
        };
      } else {
        // Formatting with no plain form.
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

  /** Underline and strikethrough, where the file's site shows them. */
  readonly marks: boolean;

  /** Callouts, where the file's site draws them. */
  readonly callouts: boolean;

  constructor(marks = false, callouts = true) {
    this.marks = marks;
    this.callouts = callouts;
  }

  /** The comparison reading of Markdown, as this file's readers read it. */
  reading(markdown: string): StructureNode[] {
    return structureOf(markdown, this.marks, this.callouts);
  }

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
    return this.writeContent([content]);
  }

  /** Write blocks of the editor's document out as Markdown. */
  writeContent(content: JSONContent[]): string {
    this.open({ type: "doc", content }, "json");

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
      extensions: markdownEditorExtensions({ marks: this.marks }),
      content,
      contentType,
    });
  }
}
