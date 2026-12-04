import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import SourceComparisonView from "./SourceComparisonView";

/** The end of every highlight's name, after its label. */
const HIGHLIGHT = /\. Press to hide the highlight for ten seconds\.$/;

describe("SourceComparisonView", () => {
  it("shows the supplier's row exactly as written, its own risk cell included", () => {
    renderWithRouter(<SourceComparisonView />);

    const written = screen.getByRole("table", { name: "The supplier's row, as written" });

    expect(
      within(written).getByText("High reading not flagged to the practice"),
    ).toBeInTheDocument();
    expect(within(written).getByText("Medium")).toBeInTheDocument();
  });

  it("shows what Turva made of it, without the supplier's scores or a risk level", () => {
    renderWithRouter(<SourceComparisonView />);

    const read = screen.getByRole("table", { name: "What Turva made of it" });

    expect(
      within(read).getByText("Configurable thresholds; alert delivery log"),
    ).toBeInTheDocument();
    expect(within(read).queryByText("Severity")).toBeNull();
    expect(within(read).queryByText("Risk")).toBeNull();
    expect(screen.queryByRole("img", { name: /^Risk level/ })).toBeNull();
  });

  it("asks what happens to the row, with nothing chosen yet", () => {
    renderWithRouter(<SourceComparisonView />);

    expect(
      screen.getByRole("radio", { name: "Leave it out, with a reason" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("radio", { name: "Add it to the hazard log as a new hazard" }),
    ).not.toBeChecked();
  });

  it("highlights what to do on the page, in order", () => {
    renderWithRouter(<SourceComparisonView />);

    const labels = screen
      .getAllByRole("button", { name: HIGHLIGHT })
      .map((highlight) => highlight.getAttribute("aria-label")?.replace(HIGHLIGHT, ""));

    expect(labels).toEqual([
      "1. The supplier's words",
      "2. What Turva read",
      "3. Decide what happens to it",
    ]);
  });
});
