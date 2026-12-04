import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithRouter } from "@/test/test-utils";
import SupplierDocumentView from "./SupplierDocumentView";

describe("SupplierDocumentView", () => {
  it("is titled with the document's reference and name", () => {
    renderWithRouter(<SupplierDocumentView />);

    expect(
      screen.getByRole("heading", { level: 1, name: "SRC-001: BP@Home clinical safety case" }),
    ).toBeInTheDocument();
  });

  it("lists what was said about the document, and what Turva recorded", () => {
    renderWithRouter(<SupplierDocumentView />);

    const terms = screen.getAllByRole("term").map((term) => term.textContent);

    expect(terms).toEqual(
      expect.arrayContaining([
        "Supplier",
        "Document reference",
        "Version",
        "Supplier's date",
        "Uploaded by",
        "Uploaded on",
        "File type and size",
      ]),
    );
    expect(screen.getByText("Example Supplier Ltd")).toBeInTheDocument();
    expect(screen.getByText("1 May 2026")).toBeInTheDocument();
    expect(
      screen.getByText("As stated by the document. Not verified by Turva."),
    ).toBeInTheDocument();
  });

  it("offers the original back, and points to reading its hazards", () => {
    renderWithRouter(<SupplierDocumentView />);

    expect(screen.getByRole("button", { name: "Download the original" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "The next step is: Read its hazards" }),
    ).toBeInTheDocument();
  });

  it("points at what to read, in order, only when highlighted", () => {
    const { unmount } = renderWithRouter(<SupplierDocumentView />);

    expect(screen.queryByRole("button", { name: /^1\. Read what Turva kept\./ })).toBeNull();
    unmount();

    renderWithRouter(<SupplierDocumentView highlighted />);

    expect(
      screen.getByRole("button", { name: /^1\. Read what Turva kept\./ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^2\. Then read its hazards\./ }),
    ).toBeInTheDocument();
  });
});
