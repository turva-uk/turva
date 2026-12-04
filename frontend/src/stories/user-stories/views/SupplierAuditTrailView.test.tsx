import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import SupplierAuditTrailView from "./SupplierAuditTrailView";

describe("SupplierAuditTrailView", () => {
  it("is titled as the file's audit trail", () => {
    renderWithRouter(<SupplierAuditTrailView />);

    expect(screen.getByRole("heading", { level: 1, name: "Audit trail" })).toBeInTheDocument();
  });

  it("shows the upload as the newest change, attributed to the lead CSO", () => {
    renderWithRouter(<SupplierAuditTrailView />);

    const table = screen.getByRole("table", { name: "Change history" });
    const [, newest] = within(table).getAllByRole("row");

    expect(newest).toBeDefined();
    expect(newest).toHaveTextContent("Upload supplier safety case SRC-001");
    expect(newest).toHaveTextContent("Dr Anita Patel");
  });

  it("shows no highlight unless asked", () => {
    renderWithRouter(<SupplierAuditTrailView />);

    expect(screen.queryByRole("button", { name: /^Read this\./ })).toBeNull();
  });

  describe("when highlighted", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("draws the highlight over the newest row, from where the row sits", () => {
      // jsdom lays nothing out, so give the area and its first row a place:
      // the row a quarter of the way down, half the area's width, a tenth high.
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
        this: HTMLElement,
      ) {
        const isRow = this.matches("tbody tr");

        return DOMRect.fromRect(
          isRow
            ? { x: 100, y: 250, width: 500, height: 100 }
            : { x: 0, y: 0, width: 1000, height: 1000 },
        );
      });

      renderWithRouter(<SupplierAuditTrailView highlighted />);

      expect(screen.getByRole("button", { name: /^Read this\./ })).toHaveStyle({
        left: "calc(10% + -8px)",
        top: "calc(25% + -8px)",
        width: "calc(50% + 16px)",
        height: "calc(10% + 16px)",
      });
    });

    it("draws nothing while the page has no size", () => {
      renderWithRouter(<SupplierAuditTrailView highlighted />);

      expect(screen.queryByRole("button", { name: /^Read this\./ })).toBeNull();
    });
  });
});
