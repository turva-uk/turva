/**
 * Where a reading sits in the supplier's document, for `SupplierDocumentFrame`.
 *
 * Turva's reader numbers the tables it sees from 1, and numbers a reading's
 * rows on through every table of a continued hazard log, leaving out each
 * table's heading row. The server's walk gives each table the reader's
 * number and each row its place in that table, from 0 for the heading row,
 * so a reading's table and row point at one place, with no matching by text.
 * `safety_file/tests/test_word_walk.py` checks the server keeps to this.
 *
 * A PDF has no tables of its own to number, so its reader records a box
 * for each table and row it read: where it sits on its page. A reading
 * recorded before boxes were has none, and its pages show no highlight.
 */

import type {
  ExtractionCandidate,
  ItemLocation,
  PageBox,
  SupplierDocument,
  SupplierPdf,
  SupplierTable,
  UnreadableItem,
} from "@/lib/safety";
import { readTables } from "./extractionText";

/** One box on one page of a PDF. */
export interface PlacedBox {
  page: number;
  box: PageBox;
}

/**
 * What the frame marks: the tables Turva read, or one row of them, in a
 * Word document; or boxes on a PDF's pages.
 */
export type DocumentHighlight =
  { tables: number[] } | { table: number; row: number } | { boxes: PlacedBox[] };

/** Whether a value is a box: four fractions of the page, wider and taller than nothing. */
export function isPageBox(value: unknown): value is PageBox {
  if (!Array.isArray(value) || value.length !== 4) return false;
  const numbers = value.filter(
    (each: unknown): each is number => typeof each === "number" && each >= 0 && each <= 1,
  );
  if (numbers.length !== 4) return false;

  const [left = 0, top = 0, right = 0, bottom = 0] = numbers;
  return left < right && top < bottom;
}

/** The boxes of the tables a PDF reading read, from its locator; none for an older reading. */
export function readBoxes(locator: Record<string, unknown>): PlacedBox[] {
  const boxes = locator.boxes;
  if (!Array.isArray(boxes)) return [];

  return boxes.flatMap((entry: unknown) => {
    if (typeof entry !== "object" || entry === null) return [];
    if (!("page" in entry) || !("box" in entry)) return [];
    const { page, box } = entry;
    if (typeof page !== "number" || !Number.isInteger(page) || page < 1) return [];
    return isPageBox(box) ? [{ page, box }] : [];
  });
}

function numberedTables(document: SupplierDocument): Map<number, SupplierTable> {
  const tables = new Map<number, SupplierTable>();

  for (const block of document.blocks) {
    if (block.kind === "table" && block.number !== null) tables.set(block.number, block);
  }

  return tables;
}

/**
 * The row a reading's item came from, as a table number and that row's
 * place in it, or null when the item has no row, such as "no hazard table
 * found", or points past the tables.
 */
export function findRow(
  document: SupplierDocument,
  locator: Record<string, unknown>,
  location: ItemLocation,
): { table: number; row: number } | null {
  if (location.row === undefined || location.table === undefined) return null;

  const tables = numberedTables(document);
  let remaining = location.row;

  for (const number of readTables(locator)) {
    const table = tables.get(number);
    if (!table) return null;

    // The rows the reader reads: every row it sees but the heading row.
    const body = table.rows.filter((row) => row.index !== null && row.index > 0);
    if (remaining <= body.length) {
      const found = body[remaining - 1];
      if (number !== location.table || !found || found.index === null) return null;
      return { table: number, row: found.index };
    }
    remaining -= body.length;
  }

  return null;
}

/**
 * The highlight for a whole reading: the boxes of a PDF's tables, the
 * tables of a Word document, or none.
 */
export function readingHighlight(locator: Record<string, unknown>): DocumentHighlight | null {
  const boxes = readBoxes(locator);
  if (boxes.length > 0) return { boxes };

  const tables = readTables(locator);
  return tables.length > 0 ? { tables } : null;
}

/** Whether the document is a PDF's pages, not a Word document's walk. */
export function isPdf(document: SupplierDocument | SupplierPdf): document is SupplierPdf {
  return "pages" in document;
}

/**
 * The highlight for one item of a reading: its row, or, if the row cannot
 * be placed, the tables the reading read.
 */
export function itemHighlight(
  document: SupplierDocument | SupplierPdf,
  locator: Record<string, unknown>,
  item: ExtractionCandidate | UnreadableItem,
): DocumentHighlight | null {
  if (isPdf(document)) {
    const page = item.location.page;
    if (page !== undefined && isPageBox(item.box)) return { boxes: [{ page, box: item.box }] };
    return readingHighlight(locator);
  }

  return findRow(document, locator, item.location) ?? readingHighlight(locator);
}
