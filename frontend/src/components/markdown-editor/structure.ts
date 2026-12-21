/**
 * The plain tree of what a person sees in the editor.
 *
 * It mirrors `structure_of()` in `app/safetyfiles/documents.py`, field for
 * field. The server reads a document with Python-Markdown, as the safety
 * file's readers do. The editor reads it the way GitHub does. Comparing
 * the two trees shows where the two readings of one source differ, such
 * as a list nested by two spaces, which is nested here and flat there.
 *
 * This says what the person sees. It is never the authority on what the
 * file means: only the server's reading is.
 */

import { Marked } from "marked";
import { calloutMarkedExtension } from "./callout";
import { marksMarkedExtension } from "./siteMarks";
import { commentBody } from "./htmlComment";

/** One node of a reading. The same shape as the server's JSON. */
export interface StructureNode {
  type: string;
  [field: string]: unknown;
}

/**
 * Comparison only: this HTML is never inserted into a page. Marked
 * normalises list markers, table padding and final newlines without
 * throwing away punctuation, comments, link targets or document structure.
 */
export const fidelityParser = new Marked({
  async: false,
  gfm: true,
  renderer: {
    html({ text }) {
      // Marked 17 includes surrounding blank lines in raw comment tokens.
      // Ignore only that inter-block spacing, never whitespace inside a note.
      const body = commentBody(text);

      return body === null ? text : `<!--${body}-->\n`;
    },
  },
});

// Callouts, read as the site reads them rather than as code samples.
fidelityParser.use(calloutMarkedExtension);

/**
 * The comparison reader for a safety file whose site shows underline and
 * strikethrough: `fidelityParser`, and the two add-ons' readings.
 */
export const markedFidelityParser = new Marked({
  async: false,
  gfm: true,
  renderer: {
    html({ text }) {
      const body = commentBody(text);

      return body === null ? text : `<!--${body}-->\n`;
    },
  },
});

markedFidelityParser.use(calloutMarkedExtension, marksMarkedExtension);

/**
 * The comparison readers for a safety file whose site draws no callout, as
 * one made since 21 December 2026: `!!! note` is the words typed, as the
 * server's reader and the site read it there.
 */
const plainFidelityParser = new Marked({
  async: false,
  gfm: true,
  renderer: {
    html({ text }) {
      const body = commentBody(text);

      return body === null ? text : `<!--${body}-->\n`;
    },
  },
});

const plainMarkedFidelityParser = new Marked({
  async: false,
  gfm: true,
  renderer: {
    html({ text }) {
      const body = commentBody(text);

      return body === null ? text : `<!--${body}-->\n`;
    },
  },
});

plainMarkedFidelityParser.use(marksMarkedExtension);

/** Node types that sit inside a line of text. Every other type is a block. */
const INLINE_TYPES = new Set([
  "text",
  "emphasis",
  "strong",
  "link",
  "inline_code",
  "break",
  "image",
  "comment",
]);

/** Elements a browser draws as blocks, as the server lists them. */
// prettier-ignore
const BLOCK_TAGS = new Set([
  "address", "article", "aside", "blockquote", "body", "caption", "dd", "details",
  "dialog", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form",
  "h1", "h2", "h3", "h4", "h5", "h6", "head", "header", "hgroup", "hr", "html", "li",
  "main", "menu", "nav", "ol", "p", "pre", "search", "section", "summary", "table",
  "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
]);

/** Elements whose text a browser shows exactly as written. */
const EXACT_TAGS = new Set([
  "pre",
  "textarea",
  "script",
  "style",
  "listing",
  "plaintext",
  "xmp",
]);

/** Attributes the server's HTML reader gives as a list of words. */
const LIST_ATTRIBUTES = new Set(["class", "rel", "rev", "headers", "accesskey", "dropzone"]);

const HEADING = /^h([1-6])$/;
const LANGUAGE = /^language-([\w.+-]+)$/;
const ALIGNMENT = /^\s*text-align\s*:\s*(left|center|right)\s*;?\s*$/i;
/** The white space a browser folds. A non-breaking space is not among it. */
const WHITE_SPACE = /[ \t\n\f\r]+/g;
const ONLY_WHITE_SPACE = /^[ \t\n\f\r]*$/;
const MAX_NODES = 20_000;
const MAX_DEPTH = 40;

/**
 * The reading of a document, or of one block of it, as the editor sees it.
 *
 * The source is parsed to HTML that is held in an inert template: nothing
 * in it runs, loads or is shown. Throws when the source is too large or
 * too deeply nested to read, so a caller locks what it cannot read.
 * `marks` reads underline and strikethrough, for a safety file whose own
 * site shows them. `callouts` reads `!!! note` as a callout, for a safety
 * file whose own site draws one; elsewhere it is the words typed.
 */
export function structureOf(markdown: string, marks = false, callouts = true): StructureNode[] {
  const parser = callouts
    ? marks
      ? markedFidelityParser
      : fidelityParser
    : marks
      ? plainMarkedFidelityParser
      : plainFidelityParser;

  return new Reading().content(inertContent(parser.parse(markdown, { async: false })), -1);
}

/**
 * HTML parsed where it can do nothing. A template's content belongs to a
 * document of its own that has no window, so a script in it never runs
 * and an image in it is never fetched. HTML put into an element of the
 * page itself would do both.
 */
export function inertContent(html: string): DocumentFragment {
  const template = document.createElement("template");

  template.innerHTML = html;

  return template.content;
}

class Reading {
  private nodes = 0;
  private readonly identifiers = new Set<string>();

  content(parent: ParentNode & Node, depth: number): StructureNode[] {
    const nodes: StructureNode[] = [];

    for (const child of parent.childNodes) {
      const node = this.node(child, depth + 1);
      const last = nodes.at(-1);

      if (node.type === "text" && last?.type === "text") {
        last["text"] = `${String(last["text"])}${String(node["text"])}`;
      } else {
        nodes.push(node);
      }
    }

    if (insideExactText(parent)) return nodes;

    // Only a block has edges where a space is not drawn. Inside a link, or
    // any other element that sits in a line of text, a space at the start
    // or end is drawn like any other.
    const isBlock = !(parent instanceof Element) || BLOCK_TAGS.has(parent.localName);

    return tidied(nodes, !isBlock);
  }

  private node(child: ChildNode, depth: number): StructureNode {
    this.nodes += 1;
    if (this.nodes > MAX_NODES || depth > MAX_DEPTH) {
      throw new Error("The document is too large or too deeply nested to check.");
    }

    if (child.nodeType === Node.COMMENT_NODE) {
      return { type: "comment", text: child.nodeValue ?? "" };
    }
    if (child.nodeType === Node.TEXT_NODE) {
      return { type: "text", text: child.nodeValue ?? "" };
    }
    if (!(child instanceof Element)) {
      return { type: "raw", kind: child.nodeName.toLowerCase(), text: child.nodeValue ?? "" };
    }

    return this.plain(child, depth) ?? this.element(child, depth);
  }

  /** The fallback, which keeps everything: tag, attributes and children. */
  private element(element: Element, depth: number): StructureNode {
    const attrs: Record<string, string | string[]> = {};

    for (const name of element.getAttributeNames().sort()) {
      const value = element.getAttribute(name) ?? "";

      attrs[name] = LIST_ATTRIBUTES.has(name) ? value.split(/\s+/).filter(Boolean) : value;
    }

    return {
      type: "element",
      tag: element.localName,
      attrs,
      children: this.content(contentOf(element), depth),
    };
  }

  /** The plain form of what Markdown itself writes, or null for the fallback. */
  private plain(element: Element, depth: number): StructureNode | null {
    const name = element.localName;
    const attrs = new Set(element.getAttributeNames());
    const heading = HEADING.exec(name);
    const children = () => this.content(element, depth);

    if (name === "p" && attrs.size === 0) return { type: "paragraph", children: children() };
    if (heading && within(attrs, ["id"])) {
      return {
        type: "heading",
        level: Number(heading[1]),
        id: element.getAttribute("id") ?? this.identifier(element.textContent ?? ""),
        children: children(),
      };
    }
    if (name === "ul" || name === "ol") return this.list(element, depth);
    if (name === "blockquote" && attrs.size === 0)
      return { type: "quote", children: children() };
    if (name === "pre") return code(element);
    if (name === "hr" && attrs.size === 0) return { type: "rule" };
    if (name === "br" && attrs.size === 0) return { type: "break" };
    if ((name === "em" || name === "strong") && attrs.size === 0) {
      return { type: name === "em" ? "emphasis" : "strong", children: children() };
    }
    if (name === "a" && attrs.has("href") && within(attrs, ["href", "title"])) {
      const link: StructureNode = {
        type: "link",
        href: element.getAttribute("href") ?? "",
        children: children(),
      };

      if (attrs.has("title")) link["title"] = element.getAttribute("title") ?? "";

      return link;
    }
    if (name === "code" && attrs.size === 0) {
      return { type: "inline_code", text: element.textContent ?? "" };
    }
    if (name === "img" && attrs.has("src") && within(attrs, ["src", "alt", "title"])) {
      const image: StructureNode = { type: "image" };

      for (const attribute of [...attrs].sort()) {
        image[attribute] = element.getAttribute(attribute) ?? "";
      }

      return image;
    }
    if (name === "table" && attrs.size === 0) return this.table(element, depth);
    if (name === "div" && attrs.size === 1 && element.classList.contains("admonition")) {
      return this.admonition(element, depth, false);
    }
    if (name === "details" && within(attrs, ["class", "open"])) {
      return this.admonition(element, depth, true);
    }

    return null;
  }

  /**
   * A callout: its type, its title and its body. A callout with more than
   * one type, or whose title is not where the site writes it, is kept
   * whole as an element instead, as the server's reader does.
   */
  private admonition(
    element: Element,
    depth: number,
    collapsible: boolean,
  ): StructureNode | null {
    const types = [...element.classList].filter((name) => name !== "admonition");
    const title = element.firstElementChild;

    if (types.length > 1 || title === null) return null;
    if (title.localName !== (collapsible ? "summary" : "p")) return null;

    const titleAttributes = title.getAttributeNames();
    const plainTitle = collapsible
      ? titleAttributes.length === 0
      : titleAttributes.length === 1 && title.getAttribute("class") === "admonition-title";

    if (!plainTitle) return null;

    // The title is read on its own, then taken out so it is not also read
    // as the first paragraph of the body.
    const titleNodes = this.content(title, depth + 1);

    title.remove();

    return {
      type: "admonition",
      kind: types[0] ?? null,
      collapsible,
      open: collapsible && element.hasAttribute("open"),
      title: titleNodes,
      children: this.content(element, depth),
    };
  }

  private list(element: Element, depth: number): StructureNode | null {
    const ordered = element.localName === "ol";
    const items = onlyElements(element, ["li"]);
    const attrs = element.getAttributeNames();

    if (items === null || !within(new Set(attrs), ordered ? ["start"] : [])) return null;
    if (items.some((item) => item.getAttributeNames().length > 0)) return null;

    const node: StructureNode = { type: "list", ordered };

    if (ordered) {
      const start = element.getAttribute("start") ?? "1";

      if (!/^[0-9]+$/.test(start)) return null;
      node["start"] = Number(start);
    }
    node["items"] = items.map((item) => ({ children: this.content(item, depth + 1) }));

    return node;
  }

  private table(element: Element, depth: number): StructureNode | null {
    const sections = onlyElements(element, ["thead", "tbody"]);
    const names = sections?.map((section) => section.localName).join(" ");

    // Marked leaves the body out of a table with no rows; the server's
    // reader writes an empty one. Both are a table with no rows.
    if (!sections || (names !== "thead tbody" && names !== "thead")) return null;
    if (sections.some((section) => section.getAttributeNames().length > 0)) return null;

    const [head, body] = sections;
    const headRows = head ? onlyElements(head, ["tr"]) : null;
    const bodyRows = body ? onlyElements(body, ["tr"]) : [];

    if (!headRows || !bodyRows || headRows.length !== 1 || !headRows[0]) return null;

    const header = this.row(headRows[0], "th", depth);
    const rows = bodyRows.map((row) => this.row(row, "td", depth));

    if (!header) return null;

    const complete: StructureNode[][][] = [];

    for (const row of rows) {
      if (!row || !sameList(row.align, header.align)) return null;
      complete.push(row.cells);
    }

    return { type: "table", align: header.align, header: header.cells, rows: complete };
  }

  /** One table row: the alignment of each cell, and the content of each. */
  private row(
    element: Element,
    cellName: string,
    depth: number,
  ): { align: (string | null)[]; cells: StructureNode[][] } | null {
    const cells = onlyElements(element, [cellName]);

    if (!cells || element.getAttributeNames().length > 0) return null;

    const align: (string | null)[] = [];

    for (const cell of cells) {
      const names = cell.getAttributeNames();

      if (!within(new Set(names), ["align", "style"]) || names.length > 1) return null;

      const fromStyle = ALIGNMENT.exec(cell.getAttribute("style") ?? "")?.[1]?.toLowerCase();
      const fromAttribute = cell.getAttribute("align");

      if (cell.hasAttribute("style") && !fromStyle) return null;
      if (fromAttribute !== null && !["left", "center", "right"].includes(fromAttribute)) {
        return null;
      }
      align.push(fromStyle ?? fromAttribute ?? null);
    }

    return { align, cells: cells.map((cell) => this.content(cell, depth + 2)) };
  }

  /**
   * The identifier the published page gives a heading, worked out as
   * Python-Markdown's table of contents extension does: the words, in
   * lower case, joined by hyphens, with a number added to a repeat.
   */
  private identifier(text: string): string {
    const words = text
      .normalize("NFKD")
      // Python-Markdown keeps ASCII only, then letters, digits, "_" and "-".
      // eslint-disable-next-line no-control-regex
      .replace(/[^\x00-\x7f]/g, "")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .toLowerCase()
      .replace(/[-\s]+/g, "-");
    let identifier = words;

    while (identifier === "" || this.identifiers.has(identifier)) {
      const numbered = /^(.*)_([0-9]+)$/.exec(identifier);

      identifier = numbered
        ? `${numbered[1] ?? ""}_${String(Number(numbered[2]) + 1)}`
        : `${identifier}_1`;
    }
    this.identifiers.add(identifier);

    return identifier;
  }
}

/** A code block. Its text is kept exactly, white space and all. */
function code(element: Element): StructureNode | null {
  const children = [...element.childNodes].filter(
    (child) => child instanceof Element || (child.nodeValue ?? "") !== "",
  );
  const [only] = children;

  if (children.length !== 1 || !(only instanceof Element) || only.localName !== "code")
    return null;
  if (element.getAttributeNames().length > 0) return null;

  const classes = (only.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
  const language = classes.length === 1 ? LANGUAGE.exec(classes[0] ?? "") : null;

  if (!within(new Set(only.getAttributeNames()), ["class"])) return null;
  if (classes.length > 0 && !language) return null;

  // Marked ends a code block's text with a line ending of its own, which
  // is not part of the code. The server's reader adds none.
  const text = only.textContent ?? "";

  return {
    type: "code",
    language: language?.[1] ?? null,
    text: text.endsWith("\n") ? text.slice(0, -1) : text,
  };
}

/** A template's children are in its content, not in the element itself. */
function contentOf(element: Element): ParentNode & Node {
  return element instanceof HTMLTemplateElement ? element.content : element;
}

function within(names: Set<string>, allowed: string[]): boolean {
  return [...names].every((name) => allowed.includes(name));
}

function sameList(left: (string | null)[], right: (string | null)[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** An element's children when all are elements with these names, bar white space. */
function onlyElements(element: Element, names: string[]): Element[] | null {
  const found: Element[] = [];

  for (const child of element.childNodes) {
    if (child instanceof Element && names.includes(child.localName)) {
      found.push(child);
    } else if (
      child.nodeType === Node.TEXT_NODE &&
      ONLY_WHITE_SPACE.test(child.nodeValue ?? "")
    ) {
      continue;
    } else {
      return null;
    }
  }

  return found;
}

function insideExactText(parent: Node): boolean {
  for (let node: Node | null = parent; node; node = node.parentNode) {
    if (node instanceof Element && EXACT_TAGS.has(node.localName)) return true;
  }

  return false;
}

/**
 * Fold white space in text as a browser does, and drop what it would not
 * show. A run counts as one space. It counts as nothing beside a line
 * break and beside another block. It counts as nothing at the start or
 * end of a block too, but `edgesShow` is true for the content of an
 * element inside a line of text, where a space at either end is drawn.
 */
function tidied(nodes: StructureNode[], edgesShow = false): StructureNode[] {
  const tidy: StructureNode[] = [];

  nodes.forEach((node, position) => {
    if (node.type !== "text") {
      tidy.push(node);
      return;
    }

    const before = nodes[position - 1];
    const after = nodes[position + 1];
    let text = String(node["text"]).replace(WHITE_SPACE, " ");

    if (!(before ? showsASpaceBeside(before) : edgesShow)) text = text.replace(/^ +/, "");
    if (!(after ? showsASpaceBeside(after) : edgesShow)) text = text.replace(/ +$/, "");
    if (text) tidy.push({ type: "text", text });
  });

  return tidy;
}

/** Whether a space next to this node is drawn: it is, beside inline content. */
function showsASpaceBeside(node: StructureNode): boolean {
  if (node.type === "break") return false;
  if (node.type === "element") return !BLOCK_TAGS.has(String(node["tag"]));

  return INLINE_TYPES.has(node.type);
}

/** A run of text, or one other thing in a line of text, with the formatting on it. */
type Run = StructureNode & { marks: string[] };

/**
 * Whether two readings show a person the same thing.
 *
 * Both are compared in one normal form, because a tree can differ where
 * nothing a person sees does. Strong text holding emphasis looks the same
 * as emphasis holding strong text, and a heading's identifier is worked
 * out from its words. Everything a person can see still counts: the
 * words, each space, what is bold or a link and where it goes, and the
 * kind and order of every block.
 */
export function sameReading(left: StructureNode[], right: StructureNode[]): boolean {
  return stable(normalised(left)) === stable(normalised(right));
}

/**
 * A reading in its normal form: formatting inside a line of text becomes
 * flat runs of text, each naming what is on it, with white space folded
 * across them as a browser folds it. Blocks keep their kind and order.
 */
export function normalised(nodes: StructureNode[]): StructureNode[] {
  const normal: StructureNode[] = [];
  let runs: Run[] = [];

  for (const node of nodes) {
    if (INLINE_TYPES.has(node.type) || isInlineElement(node)) {
      collect(node, [], runs);
    } else {
      // A block ends the line of text before it.
      normal.push(...settled(runs), normalisedBlock(node));
      runs = [];
    }
  }

  return [...normal, ...settled(runs)];
}

function isInlineElement(node: StructureNode): boolean {
  return node.type === "element" && !BLOCK_TAGS.has(String(node["tag"]));
}

/** Whether a node sits inside a line of text, rather than being a block of its own. */
export function isInlineNode(node: StructureNode): boolean {
  return INLINE_TYPES.has(node.type) || isInlineElement(node);
}

function normalisedBlock(node: StructureNode): StructureNode {
  const children = (field: string): StructureNode[] => normalised(nodesIn(node[field]));

  switch (node.type) {
    case "paragraph":
    case "quote":
      return { type: node.type, children: children("children") };
    case "heading":
      // The identifier is left out: it follows from the words.
      return { type: "heading", level: node["level"], children: children("children") };
    case "list":
      return {
        ...node,
        items: nodesIn(node["items"]).map((item) => ({
          children: normalised(nodesIn(item["children"])),
        })),
      };
    case "table":
      return {
        ...node,
        header: listsIn(node["header"]).map(normalised),
        rows: (Array.isArray(node["rows"]) ? node["rows"] : []).map((row: unknown) =>
          listsIn(row).map(normalised),
        ),
      };
    case "admonition":
      return { ...node, title: children("title"), children: children("children") };
    case "element":
      return { ...node, children: children("children") };
    default:
      return node;
  }
}

/**
 * Gather one inline node into runs, carrying the formatting it sits
 * inside. A node already in normal form names its own formatting, which
 * is kept, so the normal form of a normal form is itself.
 */
function collect(node: StructureNode, marks: string[], runs: Run[]): void {
  const own = Array.isArray(node["marks"]) ? node["marks"].map(String) : [];
  const carried = [...marks, ...own];
  const inside = (mark: string): void => {
    for (const child of nodesIn(node["children"])) collect(child, [...carried, mark], runs);
  };

  switch (node.type) {
    case "break":
      // A line break looks the same inside bold text as outside it.
      runs.push({ ...node, marks: [] });
      break;
    case "emphasis":
    case "strong":
      inside(node.type);
      break;
    case "link":
      inside(`link ${JSON.stringify([node["href"], node["title"] ?? null])}`);
      break;
    case "element":
      if (isFormatting(node)) {
        inside(String(node["tag"]));
      } else {
        runs.push({
          ...node,
          children: normalised(nodesIn(node["children"])),
          marks: sorted(carried),
        });
      }
      break;
    default:
      runs.push({ ...node, marks: sorted(carried) });
  }
}

/**
 * The elements the editor makes as formatting: underline and
 * strikethrough, with no attribute. Each becomes formatting on the words
 * inside it, as bold does, so they compare the same however the Markdown
 * nests them with bold, italic, a link or each other, and however it
 * splits them. An editor cannot record either. One holding a block, as
 * raw HTML can, stays an element.
 */
const FORMATTING_TAGS = new Set(["ins", "del"]);

function isFormatting(node: StructureNode): boolean {
  const attrs = node["attrs"];

  return (
    FORMATTING_TAGS.has(String(node["tag"])) &&
    typeof attrs === "object" &&
    attrs !== null &&
    !Array.isArray(attrs) &&
    Object.keys(attrs).length === 0 &&
    // An HTML block such as `<del>` around paragraphs stays an element.
    nodesIn(node["children"]).every(
      (child: unknown) =>
        typeof child === "object" && child !== null && isInlineNode(child as StructureNode),
    )
  );
}

function sorted(marks: string[]): string[] {
  return [...new Set(marks)].sort();
}

/**
 * Fold white space across the runs of one line of text. A run of spaces
 * counts once, in the first run that holds it. It counts as nothing at
 * either end of the line and beside a line break.
 */
function settled(runs: Run[]): Run[] {
  const line: Run[] = [];
  let spaceWouldNotShow = true;

  const trimEnd = (): void => {
    for (let last = line.at(-1); last?.type === "text"; last = line.at(-1)) {
      last["text"] = String(last["text"]).replace(/ +$/, "");
      if (last["text"] !== "") return;
      line.pop();
    }
  };

  for (const run of runs) {
    if (run.type === "break") {
      trimEnd();
      line.push(run);
      spaceWouldNotShow = true;
      continue;
    }
    if (run.type !== "text") {
      line.push(run);
      spaceWouldNotShow = false;
      continue;
    }

    let text = String(run["text"]).replace(WHITE_SPACE, " ");
    const last = line.at(-1);

    if (spaceWouldNotShow) text = text.replace(/^ +/, "");
    if (text === "") continue;

    if (last?.type === "text" && stable(last.marks) === stable(run.marks)) {
      last["text"] = `${String(last["text"])}${text}`;
    } else {
      line.push({ ...run, text });
    }
    spaceWouldNotShow = text.endsWith(" ");
  }
  trimEnd();

  return line;
}

function nodesIn(value: unknown): StructureNode[] {
  return Array.isArray(value) ? (value as StructureNode[]) : [];
}

function listsIn(value: unknown): StructureNode[][] {
  return Array.isArray(value) ? value.map(nodesIn) : [];
}

/** JSON with every object's keys in order, so two equal values give equal text. */
export function stable(value: unknown): string {
  return JSON.stringify(value, (_key, inner: unknown) =>
    inner !== null && typeof inner === "object" && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).sort(([left], [right]) =>
            left < right ? -1 : left > right ? 1 : 0,
          ),
        )
      : inner,
  );
}

/**
 * Underlined and struck words, as a reading keeps them: an element with no
 * attribute, named for the type the editor makes. The server's `MARK_TAGS`.
 */
const MARK_TAGS: Readonly<Record<string, string>> = { ins: "underline", del: "strike" };

/**
 * Every node type a reading holds, at any depth. Underlined and struck
 * words are named by `MARK_TAGS`, as the server names them.
 */
export function typesIn(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const inner of value) typesIn(inner, found);
  } else if (value !== null && typeof value === "object") {
    const node = value as { type?: unknown; tag?: unknown; attrs?: unknown };
    const type = node.type;
    const bare =
      type === "element" &&
      typeof node.attrs === "object" &&
      node.attrs !== null &&
      Object.keys(node.attrs).length === 0;

    if (bare && typeof node.tag === "string" && node.tag in MARK_TAGS) {
      found.add(MARK_TAGS[node.tag] ?? "element");
    } else if (typeof type === "string") {
      found.add(type);
    }
    for (const inner of Object.values(value)) typesIn(inner, found);
  }

  return found;
}
