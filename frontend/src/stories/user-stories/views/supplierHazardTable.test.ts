import { describe, expect, it } from "vitest";
import {
  ADDED_HAZARDS,
  candidateFrom,
  H01,
  SUPPLIER_HEADINGS,
  SUPPLIER_ROWS,
} from "./supplierHazardTable";

describe("supplierHazardTable", () => {
  it("accounts for every row of the table once, in order", () => {
    expect(SUPPLIER_ROWS.map((row) => row.row)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("keeps a cell for every heading of each row it read", () => {
    for (const row of SUPPLIER_ROWS) {
      if (row.kind === "read") expect(row.cells).toHaveLength(SUPPLIER_HEADINGS.length);
    }
  });

  it("makes a candidate from copies of the cells, never rewritten", () => {
    const candidate = candidateFrom(H01);

    expect(candidate.hazard).toBe(H01.cells[1]);
    expect(candidate.controls).toBe(H01.cells[5]);
    expect(candidate.supplierSeverity).toBe("4");
    expect(candidate.supplierLikelihood).toBe("2");
  });

  it("scores the added hazards locally, not with the supplier's scores", () => {
    const first = ADDED_HAZARDS[0];

    expect(ADDED_HAZARDS).toHaveLength(4);
    expect(first?.initial).toMatchObject({ severity: 4, likelihood: 3, risk_level: 4 });
  });
});
