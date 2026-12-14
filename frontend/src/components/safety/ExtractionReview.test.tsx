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

describe("ExtractionReview", () => {
  it("lists the rows read, then what could not be read under its own heading, each in the supplier's order", () => {
    renderReview();

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([
      "Field names extraction",
      "Data extraction",
      "C-001: dGC-49 The API returns an incorrect centile",
      "C-002: Note Rows below are still being triaged.",
      "Unreadable data",
      "U-001: could not be read (merged cells)",
    ]);
  });

  it("puts everything about one hazard in its own card, with its parts as subheadings", () => {
    renderReview();

    const card = screen.getByTestId("extraction-item-C-001");
    expect(
      within(card)
        .getAllByRole("heading")
        .map((heading) => [heading.tagName, heading.textContent]),
    ).toEqual([
      ["H2", "C-001: dGC-49 The API returns an incorrect centile"],
      ["H3", "The supplier's data and Turva's extraction"],
      ["H3", "The supplier's scores"],
    ]);
    expect(within(card).getByText("Table 1, row 1")).toBeVisible();
    // Nothing of the next hazard is inside it.
    expect(within(card).queryByText(/C-002/)).toBeNull();

    const unread = screen.getByTestId("extraction-item-U-001");
    expect(
      within(unread).getByRole("heading", { level: 3, name: "What could be seen" }),
    ).toBeVisible();
    expect(within(unread).queryByText(/^Where:/)).toBeNull();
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
      "The 1st table in the Word document was read.",
      "The supplier's table has 3 rows. Turva copied 2 and could not copy 1.",
      "Please open your copy of the supplier's document and check that every hazard in it appears below. Turva may have missed one.",
      "Check the field names, then save the extraction. Nothing goes into the hazard log until you decide on each hazard.",
    ]);
    expect(screen.getAllByTestId("guidance-note")).toHaveLength(1);
    // The counts stand out from the words around them
    for (const count of ["3 rows", "copied 2", "could not copy 1"]) {
      const shown = within(note).getByText(count);
      expect(shown).toHaveStyle({ fontWeight: "700" });
      // --error-color, the light theme's error red, #c4320a
      expect(shown).toHaveStyle({ color: "rgb(196, 50, 10)" });
    }
    // The reader is recorded with the reading, and the document's page shows it
    expect(screen.queryByText(/Word table reader/)).toBeNull();
  });

  it("says each card below is one of the supplier's hazards, and how many there are", () => {
    renderReview();

    expect(
      screen.getByText(
        "Each card below is one hazard from the supplier's table, 2 in all. They are numbered C-001 onwards, C for candidate: a possible hazard for your log. Each shows how that row is copied, using the column choices above.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Each card below is a part of the supplier's table that could not be copied into fields, such as a row with merged cells or a picture, 1 in all. They are numbered U-001 onwards, U for unreadable. Check each one by hand in the supplier's document.",
      ),
    ).toBeInTheDocument();
  });

  it("leaves out the unreadable data section when every row was read", () => {
    renderReview({ extraction: { ...SAMPLE_EXTRACTION, unreadable: [] } });

    expect(screen.queryByRole("heading", { name: "Unreadable data" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Data extraction" })).toBeVisible();
  });

  it("leaves out recording when there is no reading to record", () => {
    renderReview({ onColumnMapChange: undefined });

    const note = screen.getByTestId("guidance-note");
    // Which table was read, its rows, and the check against the CSO's copy.
    expect(within(note).getAllByRole("listitem")).toHaveLength(3);
    expect(note).not.toHaveTextContent(/save the extraction/);
  });

  it("says every row was copied when none was missed", () => {
    renderReview({
      extraction: {
        ...SAMPLE_EXTRACTION,
        unreadable: [],
        counts: { ...SAMPLE_EXTRACTION.counts, rows_seen: 2, unreadable: 0 },
      },
    });

    const summary = within(screen.getByTestId("guidance-note")).getAllByRole("listitem").at(1);
    expect(summary).toHaveTextContent(
      "The supplier's table has 2 rows, and Turva copied every one.",
    );
    for (const count of ["2 rows", "copied every one"]) {
      expect(within(summary!).getByText(count)).toHaveStyle({ fontWeight: "700" });
    }
  });

  it("shows each row's cells beside what Turva made of them", () => {
    renderReview();
    const row = screen.getByTestId("extraction-item-C-001");

    expect(
      within(row).getAllByText("The API returns an incorrect centile").length,
    ).toBeGreaterThanOrEqual(2);
    expect(within(row).getByTestId("supplier-score-severity")).toHaveTextContent("4");
    expect(within(row).getByTestId("supplier-score-likelihood")).toHaveTextContent("1");
  });

  it("gives the level worked out from the supplier's scores, labelled as theirs", async () => {
    renderReview();
    const row = screen.getByTestId("extraction-item-C-001");

    expect(within(row).getByText("Overall risk:")).toBeInTheDocument();
    const overall = within(row).getByTestId("supplier-level-C-001");
    expect(await within(overall).findByText("2")).toBeInTheDocument();
    expect(overall).toHaveTextContent(/^Overall risk:\s*2$/);
  });

  it("says why a row's scores could not be read", () => {
    renderReview();
    const row = screen.getByTestId("extraction-item-C-002");

    expect(within(row).getByTestId("supplier-score-severity")).toHaveTextContent("Cannot read");
    expect(within(row).getByTestId("supplier-score-likelihood")).toHaveTextContent("Empty");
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
    const map = screen.getByRole("table", { name: "Field names extraction" });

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
