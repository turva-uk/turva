import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import ReviewedHazardLogView from "./ReviewedHazardLogView";

/** The end of every highlight's name, after its label. */
const HIGHLIGHT = /\. Press to hide the highlight for ten seconds\.$/;

describe("ReviewedHazardLogView", () => {
  it("is titled as the hazard log", () => {
    renderWithRouter(<ReviewedHazardLogView />);

    expect(screen.getByRole("heading", { level: 1, name: "Hazards" })).toBeInTheDocument();
  });

  it("says every row is decided, and how", () => {
    renderWithRouter(<ReviewedHazardLogView />);

    expect(
      screen.getByText(/6 of 6 rows decided: 4 added, 1 left out, 1 acknowledged\./),
    ).toBeInTheDocument();
  });

  it("lists the four hazards the CSO added, under the CSO's title", () => {
    renderWithRouter(<ReviewedHazardLogView />);

    expect(
      screen.getAllByText("Reading above the escalation threshold is not acted on promptly")
        .length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("Reminder text message not sent")).toBeNull();
    for (const id of ["HAZ-001", "HAZ-002", "HAZ-003", "HAZ-004"]) {
      expect(screen.getAllByText(id).length).toBeGreaterThan(0);
    }
  });

  it("highlights what to do on the page, in order", () => {
    renderWithRouter(<ReviewedHazardLogView />);

    const labels = screen
      .getAllByRole("button", { name: HIGHLIGHT })
      .map((highlight) => highlight.getAttribute("aria-label")?.replace(HIGHLIGHT, ""));

    expect(labels).toEqual(["Every row has a decision", "The hazards you added"]);
  });
});
