import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectDirectlyBelowTitle, renderWithRouter } from "@/test/test-utils";
import UploadSupplierDocumentView from "./UploadSupplierDocumentView";

describe("UploadSupplierDocumentView", () => {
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

  it("is titled for uploading a supplier safety case", () => {
    renderWithRouter(<UploadSupplierDocumentView />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Upload a supplier safety case" }),
    ).toBeInTheDocument();
  });

  it("shows the supplier's document, filled in", () => {
    renderWithRouter(<UploadSupplierDocumentView />);

    expect(screen.getByRole("textbox", { name: "Supplier" })).toHaveValue(
      "Example Supplier Ltd",
    );
    expect(screen.getByRole("textbox", { name: /^Document reference/ })).toHaveValue(
      "EXR-CSCR-0042",
    );
    expect(screen.getByRole("textbox", { name: /^Version/ })).toHaveValue("4.2");
    expect(screen.getByRole("textbox", { name: /^Supplier's date/ })).toHaveValue("1 May 2026");
    expect(screen.getByRole("textbox", { name: /^Why it is in this file/ })).toHaveValue(
      "Supplier's DCB0129 for the release being deployed",
    );
    expect(screen.getByLabelText(/^Document/, { selector: "button" })).toHaveTextContent(
      "BP at Home CSCR v4.2 FINAL.docx",
    );
  });

  it("shows no error until a document is refused", () => {
    renderWithRouter(<UploadSupplierDocumentView />);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a refused scan's error directly below the title", () => {
    renderWithRouter(<UploadSupplierDocumentView refused />);

    const error = screen.getByRole("alert");

    expect(error).toHaveTextContent(
      "Turva could not read this document. Upload the Word version, or a PDF with text in it.",
    );
    expect(error).toHaveTextContent("Your entries have not been cleared.");
    expectDirectlyBelowTitle(error);
    expect(screen.getByLabelText(/^Document/, { selector: "button" })).toHaveTextContent(
      "BP at Home CSCR v4.2 signed scan.pdf",
    );
  });

  it("offers to upload, or cancel", () => {
    renderWithRouter(<UploadSupplierDocumentView />);

    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("shows no highlights unless asked", () => {
    renderWithRouter(<UploadSupplierDocumentView />);

    expect(screen.queryByRole("button", { name: /Press to hide the highlight/ })).toBeNull();
  });

  it("numbers what to do to upload: the details, the file, then the button", () => {
    renderWithRouter(<UploadSupplierDocumentView highlights="upload" />);

    const labels = screen
      .getAllByRole("button", { name: /Press to hide the highlight/ })
      .map((highlight) => highlight.getAttribute("aria-label"));

    expect(labels).toEqual([
      "1. Say whose it is and why. Press to hide the highlight for ten seconds.",
      "2. Choose the file. Press to hide the highlight for ten seconds.",
      "3. Press to upload. Press to hide the highlight for ten seconds.",
    ]);
  });

  it("after a refusal, numbers reading why, choosing the Word copy, then uploading", () => {
    renderWithRouter(<UploadSupplierDocumentView refused highlights="another-file" />);

    const labels = screen
      .getAllByRole("button", { name: /Press to hide the highlight/ })
      .map((highlight) => highlight.getAttribute("aria-label"));

    expect(labels).toEqual([
      "1. Read why. Press to hide the highlight for ten seconds.",
      "2. Choose the Word copy. Press to hide the highlight for ten seconds.",
      "3. Press to upload. Press to hide the highlight for ten seconds.",
    ]);
    expectDirectlyBelowTitle(screen.getByRole("alert"));
  });
});
