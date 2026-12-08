import { describe, expect, it } from "vitest";

import { findRow, readingHighlight, readTables } from "./supplierDocument";
import type { SupplierDocument, SupplierRow, SupplierTable } from "@/lib/safety";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXTRACTION,
  SAMPLE_SUPPLIER_DOCUMENT,
  SAMPLE_UNREADABLE,
} from "@/test/safetyFile";

function row(index: number | null, text: string): SupplierRow {
  return {
    index,
    cells: [
      {
        paragraphs: [
          {
            kind: "paragraph",
            pieces: [{ text, bold: false, italic: false }],
            heading: null,
            list_level: null,
          },
        ],
        span: 1,
        continues_above: false,
        read: true,
      },
    ],
  };
}

function table(number: number | null, rows: SupplierRow[]): SupplierTable {
  return { kind: "table", number, rows };
}

describe("readTables", () => {
  it("reads one table or a continued log's several, and nothing else", () => {
    expect(readTables({ table: 1 })).toEqual([1]);
    expect(readTables({ tables: [2, 4] })).toEqual([2, 4]);
    expect(readTables({})).toEqual([]);
    expect(readTables({ table: "1" })).toEqual([]);
    expect(readTables({ table: 0 })).toEqual([]);
    expect(readTables({ tables: [1, "2", 2.5, -1] })).toEqual([1]);
  });
});

describe("findRow", () => {
  it("finds the sample reading's rows in the sample document", () => {
    const { locator } = SAMPLE_EXTRACTION.table;

    expect(findRow(SAMPLE_SUPPLIER_DOCUMENT, locator, SAMPLE_CANDIDATE.location)).toEqual({
      table: 1,
      row: 1,
    });
    expect(findRow(SAMPLE_SUPPLIER_DOCUMENT, locator, SAMPLE_UNREADABLE.location)).toEqual({
      table: 1,
      row: 3,
    });
  });

  it("counts a continued log's rows on through each table, past each heading row", () => {
    const document: SupplierDocument = {
      walk_version: 1,
      blocks: [
        table(1, [row(0, "Ref"), row(1, "H-01"), row(2, "H-02")]),
        table(2, [row(0, "Ref"), row(1, "H-03")]),
      ],
    };
    const locator = { tables: [1, 2] };

    expect(findRow(document, locator, { table: 1, row: 2 })).toEqual({ table: 1, row: 2 });
    expect(findRow(document, locator, { table: 2, row: 3 })).toEqual({ table: 2, row: 1 });
  });

  it("skips a row Turva's reader never saw", () => {
    const document: SupplierDocument = {
      walk_version: 1,
      blocks: [table(1, [row(0, "Ref"), row(null, "In a content control"), row(1, "H-01")])],
    };

    expect(findRow(document, { table: 1 }, { table: 1, row: 1 })).toEqual({ table: 1, row: 1 });
  });

  it("finds nothing for an item with no row, or one past the tables", () => {
    const { locator } = SAMPLE_EXTRACTION.table;

    expect(findRow(SAMPLE_SUPPLIER_DOCUMENT, locator, { page: 1 })).toBeNull();
    expect(findRow(SAMPLE_SUPPLIER_DOCUMENT, locator, { table: 1, row: 9 })).toBeNull();
    expect(findRow(SAMPLE_SUPPLIER_DOCUMENT, locator, { table: 2, row: 1 })).toBeNull();
    expect(findRow(SAMPLE_SUPPLIER_DOCUMENT, {}, SAMPLE_CANDIDATE.location)).toBeNull();
  });
});

describe("readingHighlight", () => {
  it("highlights the tables a reading read, or nothing", () => {
    expect(readingHighlight({ table: 1 })).toEqual({ tables: [1] });
    expect(readingHighlight({})).toBeNull();
  });
});
