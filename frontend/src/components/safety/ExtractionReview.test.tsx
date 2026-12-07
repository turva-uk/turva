/**
 * ExtractionReview tests.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import { SAMPLE_EXTRACTION, SCANNED_EXTRACTION, samplePreview } from "@/test/safetyFile";
import type { ColumnMap } from "@/lib/safety";
import ExtractionReview from "./ExtractionReview";

function renderReview(overrides: Partial<Parameters<typeof ExtractionReview>[0]> = {}) {
  const onColumnMapChange = vi.fn<(columnMap: ColumnMap) => void>();

  renderWithMantine(
    <ExtractionReview
      extraction={SAMPLE_EXTRACTION}
      previewAssessment={samplePreview}
      onColumnMapChange={onColumnMapChange}
      {...overrides}
    />,
  );

  return { onColumnMapChange };
}

/** One field's row in an item's comparison table, by the text of its first cell. */
function fieldRow(item: HTMLElement, field: string): HTMLElement {
  const table = within(item).getByRole("table", {
    name: "The supplier's row and what Turva made of it",
  });
  const row = within(table)
    .getAllByRole("row")
    .find((candidate) => within(candidate).queryAllByRole("cell")[0]?.textContent === field);
  if (!row) throw new Error(`No row for ${field}`);
  return row;
}

describe("ExtractionReview", () => {
  it("lists every row in the supplier's order, the one Turva could not read included", () => {
    renderReview();

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([
      "Which column is which",
      "How each row copies across",
      "C-001: dGC-49 The API returns an incorrect centile",
      "The supplier's row and what Turva made of it",
      "The supplier's scores",
      "C-002: Note Rows below are still being triaged.",
      "The supplier's row and what Turva made of it",
      "The supplier's scores",
      "U-001: could not be read (merged cells)",
      "Turva could not read this",
    ]);
  });

  it("says it all in one guidance note, as bullet points", () => {
    renderReview();

    const note = screen.getByTestId("guidance-note");
    expect(note).toHaveTextContent("Copies, not the original document");
    expect(
      within(note)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual([
      "The supplier's table has 3 rows. Turva copied 2, and could not copy 1: it is listed below for you to check by hand.",
      "Check each against the document, because Turva may have missed a hazard.",
      "Check which column is which, then record the reading. Nothing goes into the hazard log until you decide each row.",
    ]);
    expect(screen.getAllByTestId("guidance-note")).toHaveLength(1);
    // The reader is recorded with the reading, and the document's page shows it
    expect(screen.queryByText(/Word table reader/)).toBeNull();
  });

  it("says each card below is one of the supplier's hazards, and how many there are", () => {
    renderReview();

    expect(
      screen.getByText(
        "Each card below is one hazard from the supplier's table, 3 in all. It shows how Turva copies that row, using the column choices above.",
      ),
    ).toBeInTheDocument();
  });

  it("leaves out recording when there is no reading to record", () => {
    renderReview({ onColumnMapChange: undefined });

    const note = screen.getByTestId("guidance-note");
    expect(within(note).getAllByRole("listitem")).toHaveLength(2);
    expect(note).not.toHaveTextContent(/record the reading/);
  });

  it("says every row was copied when none was missed", () => {
    renderReview({
      extraction: {
        ...SAMPLE_EXTRACTION,
        unreadable: [],
        counts: { ...SAMPLE_EXTRACTION.counts, rows_seen: 2, unreadable: 0 },
      },
    });

    expect(
      screen.getByText("The supplier's table has 2 rows, and Turva copied every one."),
    ).toBeInTheDocument();
  });

  it("shows each row's cells beside what Turva made of them", () => {
    renderReview();
    const row = screen.getByTestId("extraction-item-C-001");

    expect(
      within(row).getAllByText("The API returns an incorrect centile").length,
    ).toBeGreaterThanOrEqual(2);
    expect(fieldRow(row, "Severity")).toHaveTextContent("4");
    expect(fieldRow(row, "Likelihood")).toHaveTextContent("1");
  });

  it("gives the level worked out from the supplier's scores, labelled as theirs", async () => {
    renderReview();
    const row = screen.getByTestId("extraction-item-C-001");

    expect(
      within(row).getByText("Risk level worked out from the supplier's scores"),
    ).toBeInTheDocument();
    expect(await within(row).findByRole("img", { name: /^Risk level 2,/ })).toBeInTheDocument();
    expect(within(row).getByText(/For comparison only/)).toBeInTheDocument();
  });

  it("says why a row's scores could not be read", () => {
    renderReview();
    const row = screen.getByTestId("extraction-item-C-002");

    expect(fieldRow(row, "Severity")).toHaveTextContent("Cannot read");
    expect(fieldRow(row, "Likelihood")).toHaveTextContent("Empty");
  });

  it("changes which column feeds a field", async () => {
    const { onColumnMapChange } = renderReview();

    await userEvent.click(screen.getByRole("combobox", { name: "Cause" }));
    await userEvent.click(await screen.findByRole("option", { name: "None" }));

    expect(onColumnMapChange).toHaveBeenCalledWith({
      ...SAMPLE_EXTRACTION.column_map,
      cause: null,
    });
  });

  it("offers each field only none, its own column, and the columns no other field has", async () => {
    renderReview({
      extraction: {
        ...SAMPLE_EXTRACTION,
        column_map: { ...SAMPLE_EXTRACTION.column_map, cause: null },
      },
    });
    const optionsOf = async (field: string) => {
      await userEvent.click(screen.getByRole("combobox", { name: field }));
      const names = (await screen.findAllByRole("option")).map((option) => option.textContent);
      await userEvent.keyboard("{Escape}");
      return names;
    };

    // "Cause" is the only column nobody has chosen, so each field may take it
    expect(await optionsOf("Effect")).toEqual(["None", "Cause"]);
    expect(await optionsOf("Hazard name")).toEqual(["None", "Hazard name", "Cause"]);
  });

  it("shows the map as read, unchangeable, without a handler", () => {
    renderReview({ onColumnMapChange: undefined });
    const map = screen.getByRole("table", { name: "Which column is which" });

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(map).getByRole("row", { name: /Cause Cause/ })).toBeInTheDocument();
    expect(within(map).getByRole("row", { name: /Potential harm None/ })).toBeInTheDocument();
  });

  it("disables the map while a reading is under way", () => {
    renderReview({ disabled: true });

    expect(screen.getByRole("combobox", { name: "Cause" })).toBeDisabled();
  });

  it("says a scan needs checking by hand, never that it holds no hazards", () => {
    renderReview({ extraction: SCANNED_EXTRACTION });

    expect(
      screen.getByText(/Turva could not read a hazard table in this document/),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^U-001: could not be read/ })).toBeVisible();
    expect(screen.getByText("The whole document")).toBeInTheDocument();
  });
});
