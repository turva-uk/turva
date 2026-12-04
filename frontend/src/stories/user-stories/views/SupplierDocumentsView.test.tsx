import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import SupplierDocumentsView from "./SupplierDocumentsView";

describe("SupplierDocumentsView", () => {
  it("is titled for the file's supplier documents", () => {
    renderWithRouter(<SupplierDocumentsView />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Supplier documents" }),
    ).toBeInTheDocument();
  });

  it("says Turva keeps a supplier's document as received", () => {
    renderWithRouter(<SupplierDocumentsView />);

    expect(
      screen.getByText(
        "Turva keeps a supplier's document as received. It never edits or replaces it.",
      ),
    ).toBeInTheDocument();
  });

  it("is empty, and offers to upload a supplier safety case", () => {
    renderWithRouter(<SupplierDocumentsView />);

    expect(screen.getByText("No supplier documents yet")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Upload a supplier safety case" }),
    ).toBeInTheDocument();
  });

  it("points at the upload button only when highlighted", () => {
    const { unmount } = renderWithRouter(<SupplierDocumentsView />);

    expect(screen.queryByRole("button", { name: /^Press this\./ })).not.toBeInTheDocument();
    unmount();

    renderWithRouter(<SupplierDocumentsView highlighted />);

    expect(screen.getByRole("button", { name: /^Press this\./ })).toBeInTheDocument();
  });
});
