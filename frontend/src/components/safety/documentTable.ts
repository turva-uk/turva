/**
 * Whether `DataTable` can show one of a document's tables exactly, and
 * what it would show.
 *
 * Kept apart from `DocumentContentTable` because a file exporting both a
 * component and functions defeats React's fast refresh.
 *
 * The check is strict on purpose. A safety document is a record, so a
 * table `DataTable` would change in any way, such as one with a merged
 * cell, stays a plain table, where nothing is lost.
 */

import type { DocumentNode } from "@/lib/safety";

type ElementNode = Extract<DocumentNode, { type: "element" }>;

/** What `DataTable` shows for a document's table. */
export interface DocumentTableData {
  /** The column headings, or null when the table has none */
  headers: string[] | null;
  /** Each row's cells, each cell as the nodes inside it */
  rows: DocumentNode[][][];
  /**
   * Where each row leads, when every row's first cell is only a link to
   * a section of this document, such as HAZ-001 in the hazard log. Null
   * when any row's is not, so the rows of one table all work alike.
   */
  targets: RowTarget[] | null;
}

/** A row's link to a section of the document. */
export interface RowTarget {
  fragment: string;
  /** The link's own words, such as "HAZ-001" */
  label: string;
}

/** The elements a cell may hold. Anything else, such as a list, keeps the plain table. */
const INLINE = new Set(["strong", "em", "del", "ins", "sup", "sub", "code", "br"]);

/** The parts of a header that hold nothing themselves, only what is inside them. */
const HEADER_PARTS = new Set(["thead", "tr", "th", "td"]);

/** Prefix document ids so a heading can never collide with the app's own. */
export function documentAnchor(fragment: string): string {
  return `doc-${fragment}`;
}

/**
 * Whether a table's header says nothing at all. A Markdown table must have
 * a header row, so a table of labels and values leaves it blank. Anything
 * but blank text counts as content, so a "Not shown" marker, or a tag
 * Turva does not know, keeps its header.
 */
export function isBlankHeader(node: DocumentNode): boolean {
  if (node.type === "text") return node.text.trim() === "";

  return (
    node.type === "element" &&
    HEADER_PARTS.has(node.tag) &&
    (node.children ?? []).every(isBlankHeader)
  );
}

function isElement(node: DocumentNode | undefined, tag: string): node is ElementNode {
  return node?.type === "element" && node.tag === tag;
}

/** A cell's words, or null when it holds anything but text. */
function plainText(nodes: DocumentNode[]): string | null {
  let words = "";
  for (const node of nodes) {
    if (node.type !== "text") return null;
    words += node.text;
  }

  return words.trim();
}

function isInline(node: DocumentNode): boolean {
  switch (node.type) {
    case "text":
    case "reference":
    case "unsupported":
      return true;
    case "element":
      return INLINE.has(node.tag) && (node.children ?? []).every(isInline);
    case "anchor":
    case "external":
    case "document":
      return node.children.every(isInline);
    default:
      return false;
  }
}

/**
 * A row's cells, or null when any is not a plain `tag` cell. A merged
 * cell, and one aligned to the centre or the right, is something
 * `DataTable` would not show.
 */
function readCells(row: DocumentNode, tag: "th" | "td"): DocumentNode[][] | null {
  if (!isElement(row, "tr")) return null;

  const cells: DocumentNode[][] = [];
  for (const cell of row.children ?? []) {
    if (!isElement(cell, tag)) return null;

    const { colspan, rowspan, align } = cell.attrs ?? {};
    if (colspan !== undefined || rowspan !== undefined) return null;
    if (align !== undefined && align !== "left") return null;

    cells.push(cell.children ?? []);
  }

  return cells;
}

/** A first cell's link, when it is a link to a section and nothing else. */
function readTarget(cell: DocumentNode[] | undefined): RowTarget | null {
  const link = cell?.length === 1 ? cell[0] : undefined;
  if (link?.type !== "anchor") return null;

  const label = plainText(link.children);

  return label ? { fragment: link.fragment, label } : null;
}

/** What `DataTable` would show for `table`, or null when it could not show it exactly. */
export function readDocumentTable(table: DocumentNode): DocumentTableData | null {
  if (!isElement(table, "table")) return null;

  const parts = table.children ?? [];
  const head = isElement(parts[0], "thead") ? parts[0] : null;
  const body = parts[head ? 1 : 0];
  // Anything more, such as a caption, a footer or a second body.
  if (!isElement(body, "tbody") || parts.length !== (head ? 2 : 1)) return null;

  const rows: DocumentNode[][][] = [];
  for (const row of body.children ?? []) {
    const cells = readCells(row, "td");
    if (!cells || !cells.every((cell) => cell.every(isInline))) return null;
    rows.push(cells);
  }

  const width = rows[0]?.length ?? 0;
  if (width === 0 || rows.some((row) => row.length !== width)) return null;

  let headers: string[] | null = null;
  if (head && !isBlankHeader(head)) {
    const headRows = head.children ?? [];
    const cells = headRows[0] && headRows.length === 1 ? readCells(headRows[0], "th") : null;
    if (!cells || cells.length !== width) return null;

    const words = cells.map(plainText);
    // Part of a header left blank would lose its place on a card.
    if (!words.every((word): word is string => word !== null && word !== "")) return null;
    headers = words;
  }
  // With no headings a card has no labels, so only a label and its value
  // can be shown: as a table at every width.
  if (!headers && width !== 2) return null;

  const targets = rows.map((row) => readTarget(row[0]));

  return {
    headers,
    rows,
    targets: targets.every((target): target is RowTarget => target !== null) ? targets : null,
  };
}
