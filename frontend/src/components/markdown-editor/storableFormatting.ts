/**
 * Formatting the editor holds only where Markdown can store it.
 *
 * Markdown cannot write every stretch of formatting a person can select.
 * Bold that ends on a space, `**words **`, is read as asterisks; bold on
 * the "Walk-" of "Walk-through" cannot close before a letter; an underline
 * cannot start or end inside a word. Saved, each would be read back
 * differently from what the person saw, so the save was refused.
 *
 * So the editor moves the formatting itself, as the person makes it, to the
 * nearest stretch that can be stored, and shows it there:
 *
 * - **No formatting starts or ends on a space.** A space between two words
 *   formatted alike takes their formatting whole; any other space is plain.
 * - **Formatting that would start or end inside a word where Markdown
 *   cannot, takes in the whole word.** Bold may stop beside punctuation, as
 *   in **(review)**, and inside a word between letters; underline and
 *   strikethrough only where the word's next character is not a letter or
 *   digit, as in "Walk-~~through~~".
 * - **An underline that starts with a link takes in the rest of the link**,
 *   since `[^^` can be read as a footnote.
 * - **Where kinds of formatting overlap in a way Markdown cannot nest**,
 *   found by writing the line out and reading it back, the words where
 *   they change take them whole, and if that is not enough, the spaces
 *   between differently formatted words are left plain.
 *
 * Formatting the person is still typing is left until they move on: the
 * word at the cursor, and a space just typed after bold words, so bold
 * words go on being typed bold. When the editor loses focus, that line is
 * settled too, so what a person saves is what they see. Only the lines a
 * change touches are settled: opening a document changes nothing in it.
 */

import { Extension, type Editor, type JSONContent } from "@tiptap/core";
import { Mark, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { AddMarkStep, RemoveMarkStep } from "@tiptap/pm/transform";

import { shownStructure } from "./blocks";
import { sameReading, structureOf } from "./structure";

const KEY = new PluginKey("storableFormatting");

/** A transaction that settles the line at the cursor, as when the editor loses focus. */
const SETTLE_HERE = "settleHere";

const WHITE_SPACE = /\s/u;
const PUNCTUATION = /[\p{P}\p{S}]/u;
const WORD_CHARACTER = /[\p{L}\p{N}\p{M}_]/u;

/** One position in a line of text: a character, or something that is not text. */
interface Unit {
  /** The character, or null for a line break or other inline node. */
  character: string | null;
  marks: readonly Mark[];
}

type Edge = "start" | "end";

/** Formatting that Markdown writes with delimiters that have word rules. */
function isStorableBoundary(mark: Mark, inside: string, outside: string | null): boolean {
  if (outside === null || WHITE_SPACE.test(outside)) return true;

  switch (mark.type.name) {
    case "bold":
    case "italic":
      // `**` beside punctuation inside may only face white space or
      // punctuation outside, as CommonMark's flanking rules say.
      return !PUNCTUATION.test(inside) || PUNCTUATION.test(outside);
    case "underline":
    case "strike":
      // `^^` and `~~` are read only where the word goes on with no letter
      // or digit, as the safety file's site reads them.
      return !WORD_CHARACTER.test(outside);
    default:
      // A link's brackets and code's backticks have no word rules.
      return true;
  }
}

function unitsOf(block: ProseMirrorNode): Unit[] {
  const units: Unit[] = [];

  block.forEach((child) => {
    if (child.isText) {
      for (const character of child.text ?? "") units.push({ character, marks: child.marks });
    } else {
      for (let index = 0; index < child.nodeSize; index++) {
        units.push({ character: null, marks: [] });
      }
    }
  });

  return units;
}

function isCode(unit: Unit | undefined): boolean {
  return unit?.marks.some((mark) => mark.type.name === "code") ?? false;
}

/** Whether a unit belongs to a word: a character that is neither space nor code. */
function inWord(unit: Unit | undefined): boolean {
  return (
    unit !== undefined &&
    unit.character !== null &&
    !WHITE_SPACE.test(unit.character) &&
    !isCode(unit)
  );
}

function isSpace(unit: Unit | undefined): boolean {
  return unit !== undefined && (unit.character === null || WHITE_SPACE.test(unit.character));
}

/**
 * Whether a boundary is still being typed: the cursor is at it, or inside
 * the same word, so moving it now would fight the person's typing.
 */
function nearCursor(units: Unit[], boundary: number, cursor: number | null): boolean {
  if (cursor === null) return false;

  const [from, to] = boundary < cursor ? [boundary, cursor] : [cursor, boundary];

  for (let index = from; index < to; index++) {
    if (isSpace(units[index])) return false;
  }

  return true;
}

/**
 * Where one stretch of a mark should run so Markdown can store it, or
 * null when it should go altogether. `start` and `end` are unit indices,
 * `end` exclusive.
 */
function storableStretch(
  units: Unit[],
  mark: Mark,
  start: number,
  end: number,
  cursor: number | null,
): [number, number] | null {
  let from = start;
  let to = end;
  const settles = (edge: Edge): boolean =>
    !nearCursor(units, edge === "start" ? start : end, cursor);

  if (settles("start")) {
    while (from < to && isSpace(units[from])) from++;
  }
  if (settles("end")) {
    while (to > from && isSpace(units[to - 1])) to--;
  }
  if (from >= to) return null;
  // Code's backticks have no word rules, so code may stop anywhere in a word.
  if (mark.type.name === "code") return [from, to];

  if (settles("start")) {
    const inside = units[from]?.character ?? "";
    const outside = from > 0 ? (units[from - 1]?.character ?? null) : null;

    if (inWord(units[from - 1]) && !isStorableBoundary(mark, inside, outside)) {
      while (from > 0 && inWord(units[from - 1])) from--;
    }
  }
  if (settles("end")) {
    const inside = units[to - 1]?.character ?? "";
    const outside = to < units.length ? (units[to]?.character ?? null) : null;

    if (inWord(units[to]) && !isStorableBoundary(mark, inside, outside)) {
      while (to < units.length && inWord(units[to])) to++;
    }
  }

  return [from, to];
}

/** Every distinct mark in a line of text, a link to each address counted once. */
function marksIn(units: Unit[]): Mark[] {
  const found: Mark[] = [];

  for (const unit of units) {
    for (const mark of unit.marks) {
      if (!found.some((each) => each.eq(mark))) found.push(mark);
    }
  }

  return found;
}

/** Which units each mark should cover, once every stretch of it can be stored. */
function wantedCover(units: Unit[], marks: Mark[], cursor: number | null): boolean[][] {
  return marks.map((mark) => {
    const has = units.map((unit) => unit.marks.some((each) => each.eq(mark)));
    const wanted = has.map(() => false);

    for (let start = 0; start < has.length;) {
      if (!has[start]) {
        start++;
        continue;
      }

      let end = start;

      while (end < has.length && has[end]) end++;

      const stretch = storableStretch(units, mark, start, end, cursor);

      if (stretch) {
        for (let index = stretch[0]; index < stretch[1]; index++) wanted[index] = true;
      }
      start = end;
    }

    return wanted;
  });
}

/**
 * An underline that starts where a link starts, and stops before it, takes
 * in the rest of the link. Written inside the link, it would open with
 * `[^^`, which a safety file's site can read as a footnote.
 */
function underlinesTakeInTheLink(
  units: Unit[],
  marks: Mark[],
  cover: boolean[][],
  cursor: number | null,
): void {
  marks.forEach((underline, which) => {
    const wanted = cover[which];

    if (underline.type.name !== "underline" || !wanted) return;

    for (let start = 0; start < wanted.length;) {
      if (!wanted[start]) {
        start++;
        continue;
      }

      let end = start;

      while (end < wanted.length && wanted[end]) end++;

      for (const [linkWhich, link] of marks.entries()) {
        const linked = cover[linkWhich];

        if (link.type.name !== "link" || !linked) continue;

        const on = (index: number): boolean => linked[index] ?? false;

        if (on(start) && !on(start - 1) && on(end)) {
          let linkEnd = end;

          while (on(linkEnd)) linkEnd++;

          const stretch = storableStretch(units, underline, start, linkEnd, cursor);

          if (stretch) wanted.fill(true, stretch[0], stretch[1]);
          end = Math.max(end, stretch?.[1] ?? end);
        }
      }
      start = end;
    }
  });
}

/**
 * The plainer way to store words, used only where the line as formatted
 * would not be read back as shown. A word whose formatting changes inside
 * it at more than one mark, or where other formatting runs on across the
 * change, is given each of the changing marks whole. Markdown can close
 * one mark inside a plain word, but delimiters of two side by side, such
 * as `***b****c*`, or one closing inside another, can read as something
 * else.
 */
function wholeWordsWhereMarksMeet(
  units: Unit[],
  cover: boolean[][],
  cursor: number | null,
): void {
  for (let start = 0; start < units.length;) {
    if (!inWord(units[start])) {
      start++;
      continue;
    }

    let end = start;

    while (end < units.length && inWord(units[end])) end++;

    const typing = cursor !== null && cursor >= start && cursor <= end;
    const changing = cover.filter((wanted) => {
      for (let index = start + 1; index < end; index++) {
        if (wanted[index] !== wanted[index - 1]) return true;
      }

      return false;
    });

    // Formatting that changes where other formatting runs on across the
    // change has to close inside it, which Markdown cannot write either.
    const crossed = changing.some((wanted) => {
      for (let index = start + 1; index < end; index++) {
        if (
          wanted[index] !== wanted[index - 1] &&
          cover.some((other) => other !== wanted && other[index - 1] && other[index])
        ) {
          return true;
        }
      }

      return false;
    });

    if (!typing && (changing.length > 1 || crossed)) {
      for (const wanted of changing) wanted.fill(true, start, end);
    }
    start = end;
  }
}

/**
 * The plainer way to store spaces, used only where the line as formatted
 * would not be read back as shown. A space keeps formatting only where the
 * words either side of it are formatted alike, and then takes all of it, so
 * no formatting opens or closes on a space. Any other space is plain.
 */
function settleSpaces(units: Unit[], cover: boolean[][], cursor: number | null): void {
  for (let start = 0; start < units.length;) {
    if (!isSpace(units[start])) {
      start++;
      continue;
    }

    let end = start;

    while (end < units.length && isSpace(units[end])) end++;

    const typing = cursor !== null && cursor >= start && cursor <= end;
    const between = start > 0 && end < units.length;
    const alike = between && cover.every((wanted) => wanted[start - 1] === wanted[end]);
    const formatted = cover.some((wanted) => wanted.slice(start, end).every(Boolean));

    if (!typing) {
      for (const wanted of cover) {
        wanted.fill(alike && formatted && wanted[start - 1] === true, start, end);
      }
    }
    start = end;
  }
}

/** The line of text with each mark covering what `cover` says. */
function blockWith(block: ProseMirrorNode, marks: Mark[], cover: boolean[][]): JSONContent {
  const content: JSONContent[] = [];
  let index = 0;

  block.forEach((child) => {
    if (!child.isText) {
      content.push(child.toJSON() as JSONContent);
      index += child.nodeSize;
      return;
    }

    let text = "";
    let key = "";
    const flush = (): void => {
      if (!text) return;

      // In the schema's order, as the editor keeps them, which the
      // writer's nesting follows.
      const on = Mark.setFrom(marks.filter((_mark, which) => key[which] === "1"));
      const node: JSONContent = { type: "text", text };

      if (on.length)
        node.marks = on.map((mark) => ({ type: mark.type.name, attrs: { ...mark.attrs } }));
      content.push(node);
      text = "";
    };

    for (const character of child.text ?? "") {
      const here = cover.map((wanted) => (wanted[index] ? "1" : "0")).join("");

      if (here !== key) {
        flush();
        key = here;
      }
      text += character;
      index++;
    }
    flush();
  });

  return { ...(block.toJSON() as JSONContent), content };
}

/**
 * Whether the line, formatted as `cover` says, is read back as it is shown,
 * by the safety file's readers and by the editor itself.
 */
function readsAsShown(
  editor: Editor,
  block: ProseMirrorNode,
  marks: Mark[],
  cover: boolean[][],
  siteMarks: boolean,
): boolean {
  const json = blockWith(block, marks, cover);

  try {
    const markdown = editor.markdown?.serialize({ type: "doc", content: [json] });

    if (markdown === undefined) return true;

    const shown = shownStructure([json]);
    const reopened = editor.markdown?.parse(markdown).content ?? [];

    // Read back both ways: as the safety file's readers read it, and as the
    // editor reads it when the document is opened again.
    return (
      sameReading(structureOf(markdown, siteMarks, false), shown) &&
      sameReading(shownStructure(reopened), shown)
    );
  } catch {
    return false;
  }
}

/** Move the formatting of one line of text, at `position`, to where it can be stored. */
function settleBlock(
  editor: Editor,
  tr: Transaction,
  block: ProseMirrorNode,
  position: number,
  cursor: number | null,
  siteMarks: boolean,
): void {
  const units = unitsOf(block);
  const contentStart = position + 1;
  const marks = marksIn(units);
  let cover = wantedCover(units, marks, cursor);

  underlinesTakeInTheLink(units, marks, cover, cursor);

  // One kind of formatting can always be stored once its edges are
  // settled. Where kinds overlap, Markdown cannot always nest them, so the
  // line is written out and read back, and only where it would be read
  // differently are words, then spaces, formatted more plainly.
  if (marks.length > 1) {
    for (const plainer of [wholeWordsWhereMarksMeet, settleSpaces]) {
      if (readsAsShown(editor, block, marks, cover, siteMarks)) break;

      const tried = cover.map((wanted) => [...wanted]);

      plainer(units, tried, cursor);
      cover = tried;
    }
  }

  marks.forEach((mark, which) => {
    const wanted = cover[which] ?? [];
    const has = units.map((unit) => unit.marks.some((each) => each.eq(mark)));

    for (let index = 0; index < has.length;) {
      if (has[index] === wanted[index] || units[index]?.character === null) {
        index++;
        continue;
      }

      let end = index;

      while (
        end < has.length &&
        has[end] !== wanted[end] &&
        wanted[end] === wanted[index] &&
        units[end]?.character !== null
      ) {
        end++;
      }

      if (wanted[index]) {
        tr.addMark(contentStart + index, contentStart + end, mark);
      } else {
        tr.removeMark(contentStart + index, contentStart + end, mark);
      }
      index = end;
    }
  });
}

/** The stretches of the new document that the transactions changed. */
function changedRanges(transactions: readonly Transaction[]): [number, number][] {
  let ranges: [number, number][] = [];

  for (const tr of transactions) {
    ranges = ranges.map(([from, to]) => [tr.mapping.map(from, -1), tr.mapping.map(to, 1)]);

    tr.steps.forEach((step, index) => {
      const after = tr.mapping.slice(index + 1);

      if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) {
        ranges.push([after.map(step.from, -1), after.map(step.to, 1)]);
      }
      step.getMap().forEach((_oldStart, _oldEnd, newStart, newEnd) => {
        ranges.push([after.map(newStart, -1), after.map(newEnd, 1)]);
      });
    });
  }

  return ranges;
}

/**
 * A line changed while the cursor was in it, and so left partly unsettled,
 * by a position inside it. It is settled again on every transaction until
 * the cursor leaves it.
 */
interface Waiting {
  at: number | null;
}

function settle(
  editor: Editor,
  siteMarks: boolean,
  waiting: Waiting,
  transactions: readonly Transaction[],
  state: EditorState,
): Transaction | null {
  for (const each of transactions) {
    if (waiting.at !== null) waiting.at = each.mapping.map(waiting.at);
  }
  if (transactions.some((tr) => tr.getMeta(KEY) === "settled")) return null;

  // The selection is where the person is working, so the cursor's word is
  // left alone until they leave the editor, whatever the browser reports
  // about focus.
  const leaving = transactions.some((tr) => tr.getMeta(KEY) === SETTLE_HERE);
  const { selection, doc } = state;
  const cursor = !leaving && selection.empty ? selection.from : null;
  const tr = state.tr;
  const seen = new Set<number>();
  const ranges = changedRanges(transactions);
  let stillWaiting: number | null = null;
  const visit = (block: ProseMirrorNode, position: number): void => {
    if (!block.isTextblock || seen.has(position)) return;

    seen.add(position);

    const inside =
      cursor !== null && cursor > position && cursor <= position + block.nodeSize - 1;

    if (inside) stillWaiting = cursor;
    settleBlock(editor, tr, block, position, inside ? cursor - position - 1 : null, siteMarks);
  };

  if (waiting.at !== null) ranges.push([waiting.at, waiting.at]);

  // Only the lines a change touched, so opening a document, moving through
  // it, or editing one part of it, leaves the rest as it was.
  for (const [from, to] of ranges) {
    const start = Math.max(0, Math.min(from, to) - 1);
    const end = Math.min(doc.content.size, Math.max(from, to) + 1);

    doc.nodesBetween(start, end, (node, position) => {
      visit(node, position);

      return !node.isTextblock;
    });
  }

  waiting.at = stillWaiting;
  if (!tr.docChanged) return null;

  return tr.setMeta(KEY, "settled");
}

/**
 * Keeps the editor's formatting where Markdown can store it. Part of
 * `markdownEditorExtensions`, so every editor that saves has it.
 */
export const StorableFormatting = Extension.create<{ marks: boolean }>({
  name: "storableFormatting",

  addOptions() {
    return { marks: false };
  },

  onBlur() {
    settleFormatting(this.editor);
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const siteMarks = this.options.marks;
    const waiting: Waiting = { at: null };

    return [
      new Plugin({
        key: KEY,
        appendTransaction: (transactions, _oldState, state) =>
          settle(editor, siteMarks, waiting, transactions, state),
      }),
    ];
  },
});

/** Settle the line the selection is in, word at the cursor too, as when the editor loses focus. */
export function settleFormatting(editor: Editor): void {
  editor.view.dispatch(editor.state.tr.setMeta(KEY, SETTLE_HERE));
}
