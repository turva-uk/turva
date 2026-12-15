/**
 * ExtractionItem tests: one item of a reading, checked against the supplier's words.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getGuidanceNote, renderWithMantine } from "@/test/test-utils";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXTRACTION,
  SAMPLE_TWO_SCORE_PAIRS,
  SAMPLE_UNREADABLE,
  samplePreview,
} from "@/test/safetyFile";
import ExtractionItem from "./ExtractionItem";
import type { PreviewAssessment } from "./useAssessmentPreview";

const HEADERS = SAMPLE_EXTRACTION.table.headers;
const COLUMN_MAP = SAMPLE_EXTRACTION.column_map;
const COMPARED = "The supplier's data and Turva's extraction";

/** The comparison's row for one field, by the text of its first cell. */
function rowOf(field: string): HTMLElement {
  const table = screen.getByRole("table", { name: COMPARED });
  const row = within(table)
    .getAllByRole("row")
    .find((candidate) => within(candidate).queryAllByRole("cell")[0]?.textContent === field);
  if (!row) throw new Error(`No row for ${field}`);
  return row;
}

/** A score's own line in "The supplier's scores", out of the table. */
function scoreLine(field: "Severity" | "Likelihood"): HTMLElement {
  return screen.getByTestId(`supplier-score-${field.toLowerCase()}`);
}

describe("ExtractionItem", () => {
  it("compares the supplier's data and Turva's extraction, field by field, in one table", () => {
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
    ).toEqual(["Field", "Supplier's data", "Turva's extraction"]);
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
    expect(rowOf("Effect")).toHaveTextContent("No column chosen");
    expect(rowOf("Effect")).toHaveTextContent("(empty)");
  });

  it("shows each score as a badge on its own line, under the supplier's scores, not in the table", async () => {
    renderWithMantine(
      <ExtractionItem
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );

    const severity = scoreLine("Severity");
    expect(within(severity).getByText("4").closest(".mantine-Badge-root")).not.toBeNull();
    expect(severity).toHaveTextContent(/^Severity:\s*4$/);
    const likelihood = scoreLine("Likelihood");
    expect(within(likelihood).getByText("1").closest(".mantine-Badge-root")).not.toBeNull();
    expect(likelihood).toHaveTextContent(/^Likelihood:\s*1$/);
    // A description list, so each label and its badge are heard as a pair.
    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual([
      "Severity:",
      "Likelihood:",
      "Overall risk:",
    ]);
    expect(screen.getAllByRole("definition")).toHaveLength(3);
    // The overall risk is a number alone, in the same badge as the scores.
    const overall = screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`);
    const level = await within(overall).findByText("2");
    expect(level.closest(".mantine-Badge-root")).not.toBeNull();
    expect(overall).toHaveTextContent(/^Overall risk:\s*2$/);
    // Out of the table, and its columns are not listed there as unused.
    const table = screen.getByRole("table", { name: COMPARED });
    expect(within(table).queryByText(/Severity|Likelihood/)).toBeNull();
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
  ] as const)("shows %s as a badge where the score would sit", (problem, field, badge) => {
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
    const row = scoreLine(field);

    expect(within(row).getByText(badge)).toBeInTheDocument();
    // In sentence case, never in capitals, and never the raw code
    expect(within(row).getByText(badge).closest(".mantine-Badge-root")).toHaveStyle({
      textTransform: "none",
    });
    expect(screen.queryByText(new RegExp(problem))).toBeNull();
    expect(screen.queryByText(/^Cannot read: /)).toBeNull();
  });

  it("adds no line naming the score columns or saying the scores are for comparison", () => {
    const { candidate, headers, columnMap } = SAMPLE_TWO_SCORE_PAIRS;
    renderWithMantine(
      <ExtractionItem
        item={candidate}
        headers={headers}
        columnMap={columnMap}
        previewAssessment={samplePreview}
      />,
    );

    expect(screen.queryByText(/From the supplier's columns/)).toBeNull();
    expect(screen.queryByText(/For comparison only/)).toBeNull();
  });

  it("says why a score or the overall risk cannot be read, on hover and to a screen reader", async () => {
    const user = userEvent.setup();
    renderWithMantine(
      <ExtractionItem
        item={{
          ...SAMPLE_CANDIDATE,
          cells: SAMPLE_CANDIDATE.cells.map((cell, index) =>
            index === COLUMN_MAP.severity ? "Moderate" : cell,
          ),
          supplier_assessment: { severity: null, likelihood: 1 },
          problems: ["severity_not_integer"],
        }}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );

    // The supplier's own word is in the reason, so it can be checked here.
    const severity = within(scoreLine("Severity")).getByRole("img", {
      name: 'Cannot read. The supplier\'s cell says "Moderate", which is not a whole number from 1 to 5.',
    });
    expect(severity).toHaveTextContent(/^Cannot read$/);
    await user.hover(severity);
    expect(await screen.findByText(/which is not a whole number from 1 to 5/)).toBeVisible();

    const overall = within(
      screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`),
    ).getByRole("img", { name: /^Cannot read\. The overall risk is worked out only from/ });
    // Keyboard focus reaches it, as hover does.
    expect(overall).toHaveAttribute("tabindex", "0");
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

    const overall = screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`);
    expect(await within(overall).findByText("2")).toBeInTheDocument();
    expect(preview).toHaveBeenCalledExactlyOnceWith(4, 1, expect.any(AbortSignal));
    expect(screen.getByText("Overall risk:")).toBeInTheDocument();
  });

  it("shows the supplier's overall risk as a number, never with Turva's acceptability words", async () => {
    renderWithMantine(
      <ExtractionItem
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );

    const overall = screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`);
    await within(overall).findByText("2");
    // Neither the words nor a name carrying them, for a screen reader.
    expect(overall).not.toHaveTextContent(/Acceptable|Undesirable|elimination/i);
    expect(within(overall).queryByRole("img")).toBeNull();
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

      // The overall risk is a "Cannot read" badge, like the score it lacks.
      expect(screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`)).toHaveTextContent(
        /^Overall risk:\s*Cannot read$/,
      );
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

    // The preview failed after the item opened, so it interrupts, as a red line in
    // the "Overall risk:" row where the badge would be.
    const row = screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`);
    expect(await within(row).findByRole("alert")).toHaveTextContent(
      "Risk level unavailable: it could not be worked out just now.",
    );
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

    expect(getGuidanceNote("Source row incomplete")).toHaveTextContent(
      "This row has 1 cells and the table has 5 headings.",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says why Turva could not read a row, where it is, and what it could see", () => {
    renderWithMantine(
      <ExtractionItem item={SAMPLE_UNREADABLE} headers={HEADERS} columnMap={COLUMN_MAP} />,
    );

    expect(
      screen.getByText(/merged with a cell beside, above or below it/),
    ).toBeInTheDocument();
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
