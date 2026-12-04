/**
 * HighlightedButtonPair tests: it draws the real button pair, and lays the
 * highlight over the main button once it can measure it.
 */

import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import HighlightedButtonPair from "./HighlightedButtonPair";
import { buttonBox } from "./highlights";

/** A rectangle at *left*, *top*, *width* by *height*. */
function rect(left: number, top: number, width: number, height: number): DOMRect {
  return new DOMRect(left, top, width, height);
}

describe("buttonBox", () => {
  it("places the button by fractions of the area", () => {
    expect(buttonBox(rect(110, 20, 100, 40), rect(100, 0, 400, 80))).toEqual({
      x: 0.025,
      y: 0.25,
      width: 0.25,
      height: 0.5,
    });
  });

  it("has no box while either has no size", () => {
    expect(buttonBox(rect(0, 0, 0, 0), rect(0, 0, 400, 80))).toBeNull();
    expect(buttonBox(rect(0, 0, 100, 40), rect(0, 0, 0, 0))).toBeNull();
  });
});

describe("HighlightedButtonPair", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("draws the real pair, its main button and Cancel", () => {
    renderWithMantine(<HighlightedButtonPair acceptLabel="Leave it out" label="Press this" />);

    expect(screen.getByRole("button", { name: "Leave it out" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("lays the highlight and its label over the main button once measured", () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(rect(0, 0, 200, 40));

    renderWithMantine(<HighlightedButtonPair acceptLabel="Leave it out" label="Press this" />);

    expect(screen.getByText("Press this")).toBeInTheDocument();
  });

  it("draws no highlight while nothing has a size", () => {
    renderWithMantine(<HighlightedButtonPair acceptLabel="Leave it out" label="Press this" />);

    expect(screen.queryByText("Press this")).not.toBeInTheDocument();
  });
});
