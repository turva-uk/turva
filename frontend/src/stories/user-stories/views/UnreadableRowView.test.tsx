import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import UnreadableRowView from "./UnreadableRowView";

/** The end of every highlight's name, after its label. */
const HIGHLIGHT = /\. Press to hide the highlight for ten seconds\.$/;

describe("UnreadableRowView", () => {
  // The button pair's highlight is laid over its main button once it can be
  // measured, so give every element a size, as a browser would.
  beforeEach(() => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 200, 40),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns that the row could not be read, with what it shows and why", () => {
    renderWithRouter(<UnreadableRowView />);

    expect(screen.getByText("Turva could not read this row")).toBeInTheDocument();
    expect(screen.getByText(/H-06 \/ H-07 \(see appendix B\)/)).toBeInTheDocument();
    expect(screen.getByText(/merged cells/)).toBeInTheDocument();
  });

  it("carries the CSO's note", () => {
    renderWithRouter(<UnreadableRowView />);

    expect(screen.getByRole("textbox", { name: /Your note/ })).toHaveValue(
      "Both cover the app's offline mode, which this deployment does not use.",
    );
  });

  it("offers to acknowledge it, or cancel", () => {
    renderWithRouter(<UnreadableRowView />);

    expect(screen.getByRole("button", { name: "Acknowledge" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("highlights what to do on the page, in order", () => {
    renderWithRouter(<UnreadableRowView />);

    const labels = screen
      .getAllByRole("button", { name: HIGHLIGHT })
      .map((highlight) => highlight.getAttribute("aria-label")?.replace(HIGHLIGHT, ""));

    expect(labels).toEqual([
      "1. Read why Turva stopped",
      "2. Write your note",
      "3. Press to acknowledge",
    ]);
  });
});
