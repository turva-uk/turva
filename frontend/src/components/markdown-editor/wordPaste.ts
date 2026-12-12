/**
 * Pasting from Word, or any other program that puts HTML on the clipboard.
 *
 * The clipboard's HTML is parsed in an inert template, where nothing runs,
 * loads or is shown, and the editor's content is then built from it node
 * by node, through a fixed allowlist: headings, paragraphs, bold and italic
 * text, lists, tables, line breaks, and links to web and email addresses.
 * No pasted element, attribute or style ever reaches the page or the
 * editor's own HTML parser. Everything else is left out, and the person is
 * told what. The words inside an element left out are kept, except where
 * the element is itself something to leave out, such as an image or a
 * script.
 *
 * Word writes a list as paragraphs, each with its bullet or number as text
 * and its level in a style, rather than as a list. Those paragraphs are
 * read back into a list, and the bullet or number written as text is left
 * out. A numbered list starts at 1, as every reader of the file numbers it.
 */

import type { JSONContent } from "@tiptap/core";

import { cleanedForPaste, inListOrder } from "./blocks";
import { inertContent } from "./structure";

/** What a paste of HTML puts into the editor, and what it left out. */
export interface PastedHtml {
  /** The blocks to insert, in the editor's own form */
  content: JSONContent[];
  /** What was left out, in words a person can read, such as "images" */
  leftOut: string[];
  /** Each kind of character nobody can see that was taken out, once, in the list's order */
  removedInvisible: string[];
}

/** The kinds of thing a paste can leave out, in the order the notice names them. */
const LEFT_OUT = {
  images: "images",
  raised: "superscript and subscript, pasted as ordinary text",
  struck: "crossed-out text, pasted as ordinary text",
  styles: "styles and fonts",
  formatting: "other formatting, such as underlining, quotes and code",
  comments: "comments",
  embedded: "scripts and embedded content",
  links: "links that were not web or email addresses",
  mergedCells: "tables with merged cells, which were pasted as text",
} as const;

type LeftOut = keyof typeof LEFT_OUT;

/** Elements left out whole, words and all. */
const DROPPED: Record<string, LeftOut> = {
  img: "images",
  picture: "images",
  svg: "images",
  "v:imagedata": "images",
  "v:shape": "images",
  canvas: "images",
  video: "embedded",
  audio: "embedded",
  iframe: "embedded",
  object: "embedded",
  embed: "embedded",
  script: "embedded",
  noscript: "embedded",
  template: "embedded",
  form: "embedded",
  input: "embedded",
  button: "embedded",
  select: "embedded",
  textarea: "embedded",
  style: "styles",
  link: "styles",
  meta: "styles",
  title: "styles",
  head: "styles",
  xml: "styles",
};

/**
 * Formatting the allowlist does not keep, whose words are kept. Each is
 * named in the notice, since some change what the words mean: 10 with a
 * raised 9 reads as 109, and crossed-out words read as meant.
 */
const UNKEPT: Record<string, LeftOut> = {
  sup: "raised",
  sub: "raised",
  s: "struck",
  strike: "struck",
  del: "struck",
  u: "formatting",
  ins: "formatting",
  mark: "formatting",
  code: "formatting",
  kbd: "formatting",
  samp: "formatting",
  tt: "formatting",
  pre: "formatting",
  blockquote: "formatting",
  q: "formatting",
  hr: "formatting",
};

const HEADING = /^h([1-6])$/;
const BLOCK_ELEMENTS = new Set([
  "p",
  "div",
  "section",
  "article",
  "blockquote",
  "pre",
  "li",
  "dd",
  "dt",
]);
const WORD_LIST = /mso-list\s*:\s*l\d+\s+level(\d+)/i;
const WORD_LIST_MARKER = /mso-list\s*:\s*ignore/i;
const NUMBERED_MARKER = /^\s*(?:\d+|[a-z]{1,4})[.)]\s*$/i;
const BOLD = /font-weight\s*:\s*(?:bold|bolder|[6-9]00)/i;
const NOT_BOLD = /font-weight\s*:\s*(?:normal|lighter|[1-5]00)/i;
const ITALIC = /font-style\s*:\s*(?:italic|oblique)/i;
/** The white space HTML folds. A non-breaking space is folded too: Word spaces with it. */
const FOLDED = /[ \t\n\r\f\u00a0]+/g;
const SAFE_LINK = new Set(["http:", "https:", "mailto:"]);
/**
 * Comments a program writes, not a person: Word's conditional comments,
 * such as `[if !supportLists]`, and the clipboard's markers round what
 * was copied.
 */
const CONDITIONAL = /^(?:\[(?:if|endif)|\s*(?:StartFragment|EndFragment)\s*$)/i;
const MAX_NODES = 20_000;

type Mark = { type: "bold" } | { type: "italic" } | { type: "link"; attrs: { href: string } };

/**
 * The editor's blocks for the HTML on a clipboard, or null when it holds
 * nothing the editor can show, so the caller pastes the plain text.
 */
export function pastedFromHtml(html: string): PastedHtml | null {
  const reading = new PasteReading();

  try {
    const content = reading.blocks(inertContent(html));

    if (content.length === 0) return null;

    return {
      content,
      leftOut: (Object.keys(LEFT_OUT) as LeftOut[])
        .filter((kind) => reading.leftOut.has(kind))
        .map((kind) => LEFT_OUT[kind]),
      removedInvisible: inListOrder(reading.removedInvisible),
    };
  } catch {
    // Too large to read here: the plain text is pasted instead.
    return null;
  }
}

/** The explanation after a paste of HTML: what was kept, and what was left out. */
export function pasteNotice(pasted: PastedHtml): string {
  const kept =
    "Its headings, bold and italic text, lists, tables and links were kept. Review it before saving.";

  return pasted.leftOut.length === 0 ? kept : `${kept} Left out: ${pasted.leftOut.join(", ")}.`;
}

class PasteReading {
  readonly leftOut = new Set<LeftOut>();
  readonly removedInvisible = new Set<string>();
  private nodes = 0;
  /** Inline content gathered for the paragraph being built */
  private line: JSONContent[] = [];

  /** The blocks in a parent, with loose inline content gathered into paragraphs. */
  blocks(parent: Node, marks: Mark[] = []): JSONContent[] {
    const blocks: JSONContent[] = [];
    const children = [...parent.childNodes];
    let index = 0;

    while (index < children.length) {
      const child = children[index];

      index += 1;
      if (!child) continue;
      this.count();

      if (isWordListItem(child)) {
        // A run of Word's list paragraphs, with only spacing and Word's
        // own conditional comments between them, is one list.
        const run = [child];

        while (index < children.length) {
          const next = children[index];

          if (next && isWordListItem(next)) run.push(next);
          else if (!next || !isSpacing(next)) break;
          index += 1;
        }
        this.flush(blocks);
        blocks.push(...this.wordList(run, marks));
        continue;
      }

      if (isBlockLevel(child)) {
        this.flush(blocks);
        blocks.push(...this.block(child, marks));
      } else {
        this.line.push(...this.inline(child, marks));
      }
    }
    this.flush(blocks);

    return blocks;
  }

  /** A block-level element as the editor's blocks. */
  private block(element: Element, marks: Mark[]): JSONContent[] {
    const name = element.localName;
    const dropped = DROPPED[name];
    const heading = HEADING.exec(name);

    this.noteStyles(element);
    if (dropped) {
      this.leftOut.add(dropped);
      return [];
    }
    if (heading) {
      // A heading is one line in the file, so a line break in one is a space.
      const content = tidied(onOneLine(this.inline(element, marks)));

      return content.length === 0
        ? []
        : [{ type: "heading", attrs: { level: Number(heading[1]) }, content }];
    }
    if (name === "ul" || name === "ol") return [this.list(element, marks)];
    if (name === "table") return this.table(element, marks);

    // A paragraph, or a wrapper such as Word's section or a bold element
    // round whole paragraphs: its own blocks, with the marks it gives.
    return this.blocks(element, this.marksWithin(element, marks));
  }

  /** End the current line as a paragraph, unless it holds nothing to show. */
  private flush(blocks: JSONContent[]): void {
    const content = tidied(this.line);

    this.line = [];
    if (content.length > 0) blocks.push({ type: "paragraph", content });
  }

  /** The inline content of a node, carrying the marks it sits inside. */
  private inline(node: Node, marks: Mark[]): JSONContent[] {
    this.count();

    if (node.nodeType === Node.TEXT_NODE) {
      const { text, removedInvisible } = cleanedForPaste(node.nodeValue ?? "");

      for (const character of removedInvisible) this.removedInvisible.add(character);

      const folded = text.replace(FOLDED, " ");

      if (folded === "") return [];

      return [
        marks.length > 0
          ? { type: "text", text: folded, marks }
          : { type: "text", text: folded },
      ];
    }
    if (node.nodeType === Node.COMMENT_NODE) {
      if (!CONDITIONAL.test(node.nodeValue ?? "")) this.leftOut.add("comments");
      return [];
    }
    if (!(node instanceof Element)) return [];

    const name = node.localName;
    const style = node.getAttribute("style") ?? "";
    const dropped = DROPPED[name];

    this.noteStyles(node);
    if (dropped) {
      this.leftOut.add(dropped);
      return [];
    }
    // Word's bullet or number, written as text before a list item.
    if (WORD_LIST_MARKER.test(style)) return [];
    if (name === "br") return [{ type: "hardBreak" }];

    const carried = this.marksWithin(node, marks);

    return [...node.childNodes].flatMap((child) => this.inline(child, carried));
  }

  /**
   * The marks inside an element: those it sits in, with its own bold,
   * italic or link added, or bold taken away where a style says not bold,
   * as Google Docs writes round a whole passage. Formatting the allowlist
   * does not keep is named in the notice.
   */
  private marksWithin(element: Element, marks: Mark[]): Mark[] {
    const name = element.localName;
    const style = element.getAttribute("style") ?? "";
    const unkept = UNKEPT[name];
    const bold =
      ((name === "b" || name === "strong") && !NOT_BOLD.test(style)) || BOLD.test(style);
    const notBold = NOT_BOLD.test(style) && !bold;
    const italic = name === "i" || name === "em" || ITALIC.test(style);
    let carried = marks;

    if (unkept) this.leftOut.add(unkept);
    if (notBold) carried = carried.filter((mark) => mark.type !== "bold");
    if (bold && !carried.some((mark) => mark.type === "bold")) {
      carried = [...carried, { type: "bold" }];
    }
    if (italic && !carried.some((mark) => mark.type === "italic")) {
      carried = [...carried, { type: "italic" }];
    }
    if (name === "a" && element.hasAttribute("href")) {
      const href = safeLink(element.getAttribute("href") ?? "");

      if (href === null) {
        this.leftOut.add("links");
      } else {
        carried = [
          ...carried.filter((mark) => mark.type !== "link"),
          { type: "link", attrs: { href } },
        ];
      }
    }

    return carried;
  }

  /** A list written as a list, with any list inside its items. */
  private list(element: Element, marks: Mark[]): JSONContent {
    const ordered = element.localName === "ol";
    const items = [...element.children]
      .filter((child) => child.localName === "li")
      .map((item) => {
        const content = this.blocks(item, marks);

        // A list item opens with a paragraph, in the editor and in the file.
        if (content[0]?.type !== "paragraph") content.unshift({ type: "paragraph" });

        return { type: "listItem", content };
      });

    return {
      type: ordered ? "orderedList" : "bulletList",
      ...(ordered ? { attrs: { start: 1 } } : {}),
      content:
        items.length > 0 ? items : [{ type: "listItem", content: [{ type: "paragraph" }] }],
    };
  }

  /** A run of Word's list paragraphs, nested by the level each names. */
  private wordList(run: Element[], marks: Mark[]): JSONContent[] {
    const top: JSONContent[] = [];
    // The list open at each level, from the outermost.
    const open: JSONContent[] = [];

    for (const paragraph of run) {
      const level = Math.max(
        1,
        Number(WORD_LIST.exec(paragraph.getAttribute("style") ?? "")?.[1] ?? 1),
      );
      const ordered = NUMBERED_MARKER.test(markerOf(paragraph));
      const content = tidied(this.inline(paragraph, marks));
      const item: JSONContent = {
        type: "listItem",
        content: [content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" }],
      };

      // Never deeper than one level below the list open now.
      const depth = Math.min(level, open.length + 1);

      open.length = Math.min(open.length, depth);

      const type = ordered ? "orderedList" : "bulletList";
      let list = open[depth - 1];

      if (!list || list.type !== type) {
        list = { type, ...(ordered ? { attrs: { start: 1 } } : {}), content: [] };

        if (depth === 1) {
          top.push(list);
        } else {
          const parentItem = open[depth - 2]?.content?.at(-1);

          parentItem?.content?.push(list);
        }
        open[depth - 1] = list;
        open.length = depth;
      }
      list.content?.push(item);
    }

    return top;
  }

  /** A table, or its cells as paragraphs when it has merged cells a table here cannot hold. */
  private table(element: Element, marks: Mark[]): JSONContent[] {
    const rows = [...element.querySelectorAll("tr")].filter(
      (row) => row.closest("table") === element,
    );
    const cellsOf = (row: Element) =>
      [...row.children].filter((cell) => cell.localName === "td" || cell.localName === "th");
    const merged = rows.some((row) =>
      cellsOf(row).some(
        (cell) =>
          Number(cell.getAttribute("colspan") ?? 1) > 1 ||
          Number(cell.getAttribute("rowspan") ?? 1) > 1,
      ),
    );

    // A caption is kept as a paragraph above the table: a table in the
    // file has no caption of its own.
    const captions = [...element.children]
      .filter((child) => child.localName === "caption")
      .flatMap((caption) => this.blocks(caption, marks));

    if (rows.length === 0) return captions;
    if (merged) {
      this.leftOut.add("mergedCells");
      return [
        ...captions,
        ...rows.flatMap((row) => cellsOf(row).flatMap((cell) => this.blocks(cell, marks))),
      ];
    }

    const width = Math.max(...rows.map((row) => cellsOf(row).length));

    if (width === 0) return captions;

    // Every reader of the file needs a heading row, so the first row is it.
    const content = rows.map((row, index) => {
      const cells = cellsOf(row).map((cell) => this.cellContent(cell, marks));

      while (cells.length < width) cells.push([]);

      return {
        type: "tableRow",
        content: cells.map((cell) => ({
          type: index === 0 ? "tableHeader" : "tableCell",
          content: [
            cell.length > 0 ? { type: "paragraph", content: cell } : { type: "paragraph" },
          ],
        })),
      };
    });

    return [...captions, { type: "table", content }];
  }

  /** A cell's words, on one line: a cell in the file holds one line of text. */
  private cellContent(cell: Element, marks: Mark[]): JSONContent[] {
    // A cell in the file holds one line, so a line break in one is a space.
    const lines = this.blocks(cell, marks).map((block) => tidied(onOneLine(textOf(block))));
    const joined: JSONContent[] = [];

    for (const line of lines) {
      if (line.length === 0) continue;
      if (joined.length > 0) joined.push({ type: "text", text: " " });
      joined.push(...line);
    }

    return tidied(joined);
  }

  private noteStyles(element: Element): void {
    if (
      element.hasAttribute("style") ||
      element.hasAttribute("class") ||
      element.localName === "font"
    ) {
      this.leftOut.add("styles");
    }
  }

  private count(): void {
    this.nodes += 1;
    if (this.nodes > MAX_NODES) throw new Error("The pasted content is too large to read.");
  }
}

/** Elements that start a block of their own, rather than sitting in a line of text. */
function isBlockElement(element: Element): boolean {
  const name = element.localName;

  return (
    BLOCK_ELEMENTS.has(name) ||
    HEADING.test(name) ||
    ["ul", "ol", "table"].includes(name) ||
    (DROPPED[name] !== undefined && name !== "img")
  );
}

/**
 * Whether a node is a block of its own: a block element, or an element
 * such as Word's `span` wrapper that holds one.
 */
function isBlockLevel(node: ChildNode): node is Element {
  if (!(node instanceof Element)) return false;

  return isBlockElement(node) || [...node.children].some(isBlockElement);
}

/** One of Word's list paragraphs, which carries its level in a style. */
function isWordListItem(node: ChildNode): node is Element {
  return node instanceof Element && WORD_LIST.test(node.getAttribute("style") ?? "");
}

/** White space between blocks, or one of Word's conditional comments. */
function isSpacing(node: ChildNode): boolean {
  if (node.nodeType === Node.TEXT_NODE) return (node.nodeValue ?? "").trim() === "";

  return node.nodeType === Node.COMMENT_NODE && CONDITIONAL.test(node.nodeValue ?? "");
}

/** The bullet or number Word wrote as text before a list item. */
function markerOf(paragraph: Element): string {
  const marker = [...paragraph.querySelectorAll("[style]")].find((each) =>
    WORD_LIST_MARKER.test(each.getAttribute("style") ?? ""),
  );

  // Only the marker's own first text: what follows it is spacing.
  return marker?.firstChild?.textContent ?? "";
}

/** A web or email address, or null for anything else, such as `javascript:`. */
function safeLink(href: string): string | null {
  try {
    const url = new URL(href.trim());

    return SAFE_LINK.has(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** Inline content with each line break made a space, for a place that holds one line. */
function onOneLine(content: JSONContent[]): JSONContent[] {
  return content.map((node) =>
    node.type === "hardBreak" ? { type: "text", text: " " } : node,
  );
}

/** The inline content of a block, with any list or table inside reduced to its words. */
function textOf(block: JSONContent): JSONContent[] {
  if (block.type === "text" || block.type === "hardBreak") return [block];

  return (block.content ?? []).flatMap((child) => {
    const inner = textOf(child);

    return child.type === "paragraph" || child.type === "listItem"
      ? [{ type: "text", text: " " }, ...inner]
      : inner;
  });
}

/**
 * Inline content as a reader shows it: runs of space folded to one, none
 * at either end of a line, and neighbouring text with the same marks
 * joined. A space at the edge of bold, italic or a link is moved outside
 * it, where the file's Markdown can hold it.
 */
function tidied(content: JSONContent[]): JSONContent[] {
  const result: JSONContent[] = [];
  // At the start of a line, a space is not drawn.
  let spaced = true;

  for (const node of content.flatMap(spacesOutsideMarks)) {
    if (node.type !== "text") {
      trimEnd(result);
      result.push(node);
      spaced = true;
      continue;
    }

    let text = (node.text ?? "").replace(/ {2,}/g, " ");

    if (spaced) text = text.replace(/^ /, "");
    if (text === "") continue;
    spaced = text.endsWith(" ");

    const last = result.at(-1);

    if (last?.type === "text" && sameMarks(last, node)) {
      result[result.length - 1] = { ...last, text: `${last.text ?? ""}${text}` };
    } else {
      result.push({ ...node, text });
    }
  }
  trimEnd(result);
  while (result[0]?.type === "hardBreak") result.shift();
  while (result.at(-1)?.type === "hardBreak") {
    result.pop();
    trimEnd(result);
  }

  return result;
}

/** A marked text with any space at its edges given back as unmarked text. */
function spacesOutsideMarks(node: JSONContent): JSONContent[] {
  if (node.type !== "text" || !node.marks?.length) return [node];

  const text = node.text ?? "";
  const words = text.trim();

  if (words === "") return [{ type: "text", text: " " }];

  return [
    ...(text.startsWith(" ") ? [{ type: "text", text: " " }] : []),
    { ...node, text: words },
    ...(text.endsWith(" ") ? [{ type: "text", text: " " }] : []),
  ];
}

function sameMarks(left: JSONContent, right: JSONContent): boolean {
  return JSON.stringify(left.marks ?? []) === JSON.stringify(right.marks ?? []);
}

/** Take the space off the end of a line, and the text node if that empties it. */
function trimEnd(result: JSONContent[]): void {
  const last = result.at(-1);

  if (last?.type !== "text") return;

  const text = (last.text ?? "").replace(/ $/, "");

  if (text === "") result.pop();
  else result[result.length - 1] = { ...last, text };
}
