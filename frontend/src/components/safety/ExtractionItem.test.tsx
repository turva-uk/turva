/**
 * ExtractionItem tests: one item of a reading, checked against the supplier's words.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithMantine } from "@/test/test-utils";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXTRACTION,
  SAMPLE_UNREADABLE,
  samplePreview,
} from "@/test/safetyFile";
import ExtractionItem from "./ExtractionItem";
import type { PreviewAssessment } from "./useAssessmentPreview";

const HEADERS = SAMPLE_EXTRACTION.table.headers;
const COLUMN_MAP = SAMPLE_EXTRACTION.column_map;
const COMPARED = "The supplier's row and what Turva made of it";

/** The comparison's row for one field, by the text of its first cell. */
function rowOf(field: string): HTMLElement {
  const table = screen.getByRole("table", { name: COMPARED });
  const row = within(table)
    .getAllByRole("row")
    .find((candidate) => within(candidate).queryAllByRole("cell")[0]?.textContent === field);
  if (!row) throw new Error(`No row for ${field}`);
  return row;
}

describe("ExtractionItem", () => {
  it("compares the supplier's row and what Turva made of it, field by field, in one table", () => {
    renderWithMantine(
      <ExtractionItem
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );
    const table = screen.getByRole("table", { name: COMPARED });

    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Field", "The supplier's cell", "What Turva made of it"]);
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => within(row).getAllByRole("cell")[0]?.textContent),
    ).toEqual([
      "Supplier's reference",
      "Hazard name",
      "Cause",
      "Effect",
      "Potential harm",
      "Supplier's controls",
      "Severity",
      "Likelihood",
    ]);
    // The supplier's cell, alone, sits on the same line as Turva's copy
    expect(
      within(rowOf("Cause"))
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual([
      "Cause",
      "A fault in the calculation library.",
      "A fault in the calculation library.",
    ]);
    expect(within(rowOf("Severity")).getAllByRole("cell")[1]).toHaveTextContent(/^4$/);
    expect(rowOf("Effect")).toHaveTextContent("No column chosen");
    expect(rowOf("Effect")).toHaveTextContent("(empty)");
  });

  it("shows the supplier's scores beside Turva's copy of them", () => {
    renderWithMantine(
      <ExtractionItem
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );

    expect(within(rowOf("Severity")).getAllByText("4")).toHaveLength(2);
    expect(within(rowOf("Likelihood")).getAllByText("1")).toHaveLength(2);
  });

  it("lists a supplier column no field reads as not used, so every cell stays in view", () => {
    renderWithMantine(
      <ExtractionItem
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={{ ...COLUMN_MAP, cause: null }}
        previewAssessment={samplePreview}
      />,
    );

    expect(rowOf("Cause")).toHaveTextContent("No column chosen");
    // The unused column is named in the field label, since its cell shows the text alone
    expect(
      within(rowOf("Not used: Cause"))
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual([
      "Not used: Cause",
      "A fault in the calculation library.",
      "Not read into a field",
    ]);
  });

  it.each([
    ["severity_not_mapped", "Severity", "Not set"],
    ["likelihood_missing", "Likelihood", "Empty"],
    ["severity_not_integer", "Severity", "Cannot read"],
  ])("shows %s as a badge where the score would sit", (problem, field, badge) => {
    renderWithMantine(
      <ExtractionItem
        item={{
          ...SAMPLE_CANDIDATE,
          supplier_assessment: { severity: null, likelihood: null },
          problems: [problem],
        }}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );
    const row = rowOf(field);

    expect(within(row).getByText(badge)).toBeInTheDocument();
    // In sentence case, never in capitals, and never the raw code
    expect(within(row).getByText(badge).closest(".mantine-Badge-root")).toHaveStyle({
      textTransform: "none",
    });
    expect(screen.queryByText(new RegExp(problem))).toBeNull();
    expect(screen.queryByText(/^Cannot read: /)).toBeNull();
  });

  it("asks the server for the level of the supplier's scores, and shows it as theirs", async () => {
    const preview = vi.fn<PreviewAssessment>(samplePreview);
    renderWithMantine(
      <ExtractionItem
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={preview}
      />,
    );

    expect(await screen.findByRole("img", { name: /^Risk level 2,/ })).toBeInTheDocument();
    expect(preview).toHaveBeenCalledExactlyOnceWith(4, 1, expect.any(AbortSignal));
    expect(
      screen.getByText("Risk level worked out from the supplier's scores"),
    ).toBeInTheDocument();
  });

  it.each([
    [null, 1],
    [4, null],
  ])(
    "works out no level without both scores, and assumes none: %s, %s",
    (severity, likelihood) => {
      const preview = vi.fn<PreviewAssessment>(samplePreview);
      renderWithMantine(
        <ExtractionItem
          item={{ ...SAMPLE_CANDIDATE, supplier_assessment: { severity, likelihood } }}
          headers={HEADERS}
          columnMap={COLUMN_MAP}
          previewAssessment={preview}
        />,
      );

      expect(screen.getByRole("alert")).toHaveTextContent("No scores have been assumed");
      expect(preview).not.toHaveBeenCalled();
    },
  );

  it("says so when the server cannot be asked", async () => {
    renderWithMantine(
      <ExtractionItem
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={() => Promise.reject(new Error("offline"))}
      />,
    );

    expect(
      await screen.findByText("Turva could not work out the risk level just now."),
    ).toBeInTheDocument();
  });

  it("warns when the row's cells do not match the table's headings", () => {
    renderWithMantine(
      <ExtractionItem
        item={{ ...SAMPLE_CANDIDATE, cells: ["Only one cell"] }}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );

    expect(screen.getByRole("alert", { name: "Source row incomplete" })).toHaveTextContent(
      "This row has 1 cells and the table has 5 headings.",
    );
  });

  it("says why Turva could not read a row, where it is, and what it could see", () => {
    renderWithMantine(
      <ExtractionItem item={SAMPLE_UNREADABLE} headers={HEADERS} columnMap={COLUMN_MAP} />,
    );

    expect(screen.getByText(/spans more than one column/)).toBeInTheDocument();
    expect(screen.getByText("Where: Table 1, row 3.")).toBeInTheDocument();
    expect(screen.getByText(SAMPLE_UNREADABLE.excerpt)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /^Risk level/ })).not.toBeInTheDocument();
  });

  it("says when Turva could see no text at all", () => {
    renderWithMantine(
      <ExtractionItem
        item={{ ...SAMPLE_UNREADABLE, excerpt: "  " }}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
      />,
    );

    expect(screen.getByText("No text.")).toBeInTheDocument();
  });
});
