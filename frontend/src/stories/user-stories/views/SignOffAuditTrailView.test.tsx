import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import SignOffAuditTrailView from "./SignOffAuditTrailView";

/** A rectangle at *left*, *top*, *width* by *height* pixels. */
function rect(left: number, top: number, width: number, height: number): DOMRect {
  return DOMRect.fromRect({ x: left, y: top, width, height });
}

describe("SignOffAuditTrailView", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("puts the approval at the top, in the CSO's name", () => {
    renderWithRouter(<SignOffAuditTrailView />);

    const table = screen.getByRole("table", { name: "Change history" });
    const [, newest] = within(table).getAllByRole("row");

    expect(newest).toBeDefined();
    expect(
      within(newest!).getByText("Approved for go-live at version 3f9c2a71"),
    ).toBeInTheDocument();
    expect(within(newest!).getByText("the accountable CSO")).toBeInTheDocument();
  });

  it("highlights nothing until the table has been laid out", () => {
    renderWithRouter(<SignOffAuditTrailView />);

    expect(
      screen.queryByRole("button", { name: /hide the highlight/ }),
    ).not.toBeInTheDocument();
  });

  it("places the highlights on the newest row's change and author", () => {
    // jsdom lays nothing out, so give the table's area and the text in its
    // cells a size: the area 1000 by 400 pixels, and every cell's text
    // 104 pixels along and down it, 192 wide and 32 high, which with 4
    // pixels of room round it is a box 100 along and down, 200 by 40.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      rect(0, 0, 1000, 400),
    );
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => rect(104, 104, 192, 32),
    });

    try {
      renderWithRouter(<SignOffAuditTrailView />);

      for (const name of [/^1\. The approval\./, /^2\. In the CSO's name\./]) {
        expect(screen.getByRole("button", { name })).toHaveStyle({
          left: "calc(10% + -8px)",
          top: "calc(25% + -8px)",
          width: "calc(20% + 16px)",
          height: "calc(10% + 16px)",
        });
      }
    } finally {
      Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
    }
  });
});
