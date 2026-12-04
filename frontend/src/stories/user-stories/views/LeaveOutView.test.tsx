import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import LeaveOutView from "./LeaveOutView";

/** The end of every highlight's name, after its label. */
const HIGHLIGHT = /\. Press to hide the highlight for ten seconds\.$/;

describe("LeaveOutView", () => {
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

  it("is titled for the supplier's hazard being left out", () => {
    renderWithRouter(<LeaveOutView />);

    expect(
      screen.getByRole("heading", { level: 1, name: "H-05 Reminder text message not sent" }),
    ).toBeInTheDocument();
  });

  it("leaves it out with the CSO's reason", () => {
    renderWithRouter(<LeaveOutView />);

    expect(screen.getByRole("radio", { name: "Leave it out, with a reason" })).toBeChecked();
    expect(screen.getByRole("textbox", { name: /Why it is left out/ })).toHaveValue(
      "Text reminders are switched off in this deployment.",
    );
    expect(screen.getByRole("textbox", { name: /Why it is left out/ })).toBeRequired();
  });

  it("offers to confirm, or cancel", () => {
    renderWithRouter(<LeaveOutView />);

    expect(screen.getByRole("button", { name: "Leave it out" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("highlights what to do on the page, in order", () => {
    renderWithRouter(<LeaveOutView />);

    const labels = screen
      .getAllByRole("button", { name: HIGHLIGHT })
      .map((highlight) => highlight.getAttribute("aria-label")?.replace(HIGHLIGHT, ""));

    expect(labels).toEqual([
      "1. Choose to leave it out",
      "2. Give the reason",
      "3. Press to leave it out",
    ]);
  });
});
