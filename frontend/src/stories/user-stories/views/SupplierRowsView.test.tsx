import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import SupplierRowsView from "./SupplierRowsView";

/** The end of every highlight's name, after its label. */
const HIGHLIGHT = /\. Press to hide the highlight for ten seconds\.$/;

describe("SupplierRowsView", () => {
  it("is titled for what Turva found", () => {
    renderWithRouter(<SupplierRowsView />);

    expect(
      screen.getByRole("heading", { level: 1, name: "What Turva found" }),
    ).toBeInTheDocument();
  });

  it("says the list is a proposal, not a reading", () => {
    renderWithRouter(<SupplierRowsView />);

    expect(screen.getByText("This list is a proposal, not a reading")).toBeInTheDocument();
  });

  it("lists all six rows, the unreadable one included, none yet decided", () => {
    renderWithRouter(<SupplierRowsView />);

    const table = screen.getByRole("table", {
      name: "Rows read from the supplier's hazard table",
    });

    expect(
      within(table).getByText("H-01 High reading not flagged to the practice"),
    ).toBeInTheDocument();
    expect(within(table).getByText("H-05 Reminder text message not sent")).toBeInTheDocument();
    expect(within(table).getByText("H-06 / H-07 (see appendix B)")).toBeInTheDocument();
    expect(within(table).getByText("Could not be read")).toBeInTheDocument();
    expect(within(table).getAllByText("Not yet decided")).toHaveLength(6);
  });

  it("highlights what to do on the page, in order", () => {
    renderWithRouter(<SupplierRowsView />);

    const labels = screen
      .getAllByRole("button", { name: HIGHLIGHT })
      .map((highlight) => highlight.getAttribute("aria-label")?.replace(HIGHLIGHT, ""));

    expect(labels).toEqual(["Every row waits for your decision"]);
  });
});
