/**
 * Where a reading sits in the supplier's document, for `SupplierDocumentFrame`.
 *
 * Turva's reader numbers the tables it sees from 1, and numbers a reading's
 * rows on through every table of a continued hazard log, leaving out each
 * table's heading row. The server's walk gives each table the reader's
 * number and each row its place in that table, from 0 for the heading row,
 * so a reading's table and row point at one place, with no matching by text.
 * `safety_file/tests/test_word_walk.py` checks the server keeps to this.
 */

import type { ItemLocation, SupplierDocument, SupplierTable } from "@/lib/safety";

/** What the frame marks: the tables Turva read, or one row of them. */
export type DocumentHighlight = { tables: number[] } | { table: number; row: number };

/** The tables a reading read, from its locator: one, or a continued log's several. */
export function readTables(locator: Record<string, unknown>): number[] {
  const several = locator.tables;
  if (Array.isArray(several)) {
    return several.filter((each): each is number => Number.isInteger(each) && each > 0);
  }

  const one = locator.table;
  return Number.isInteger(one) && (one as number) > 0 ? [one as number] : [];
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

/** The highlight for a whole reading: the tables it read, or none. */
export function readingHighlight(locator: Record<string, unknown>): DocumentHighlight | null {
  const tables = readTables(locator);
  return tables.length > 0 ? { tables } : null;
}
