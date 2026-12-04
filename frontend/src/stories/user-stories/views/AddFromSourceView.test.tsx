import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import AddFromSourceView from "./AddFromSourceView";

/** The end of every highlight's name, after its label. */
const HIGHLIGHT = /\. Press to hide the highlight for ten seconds\.$/;

describe("AddFromSourceView", () => {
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

  it("adds the hazard under the CSO's own title", () => {
    renderWithRouter(<AddFromSourceView />);

    expect(screen.getByRole("textbox", { name: /Hazard title/ })).toHaveValue(
      "Reading above the escalation threshold is not acted on promptly",
    );
  });

  it("starts every score empty, and shows the supplier's without carrying it over", () => {
    renderWithRouter(<AddFromSourceView />);

    const scores = screen.getAllByRole("combobox", { name: /^(Severity|Likelihood)/ });

    expect(scores).toHaveLength(4);
    for (const score of scores) {
      expect(score).toHaveValue("");
    }
    expect(
      screen.getByText("Supplier's assessment: severity 4, likelihood 2. Not carried over."),
    ).toBeInTheDocument();
  });

  it("offers no way to enter a risk level, and shows none", () => {
    renderWithRouter(<AddFromSourceView />);

    expect(screen.queryByRole("textbox", { name: /risk level/i })).toBeNull();
    expect(screen.queryByRole("img", { name: /^Risk level/ })).toBeNull();
  });

  it("offers to add it to the hazard log, or cancel", () => {
    renderWithRouter(<AddFromSourceView />);

    expect(screen.getByRole("button", { name: "Add to hazard log" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("highlights what to do on the page, in order", () => {
    renderWithRouter(<AddFromSourceView />);

    const labels = screen
      .getAllByRole("button", { name: HIGHLIGHT })
      .map((highlight) => highlight.getAttribute("aria-label")?.replace(HIGHLIGHT, ""));

    expect(labels).toEqual([
      "1. Put the title in your words",
      "2. Score the risk before",
      "3. Score the risk after",
      "4. Press to add",
    ]);
  });
});
