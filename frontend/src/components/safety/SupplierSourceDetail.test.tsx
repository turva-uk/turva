import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import { SAMPLE_SOURCE, SAMPLE_SOURCE_HISTORY, WITHDRAWN_SOURCE } from "@/test/safetyFile";
import SupplierSourceDetail from "./SupplierSourceDetail";
import { fileKind, fileSize } from "./supplierSource";

describe("SupplierSourceDetail", () => {
  it("marks what the document says about itself as not verified", () => {
    renderWithMantine(<SupplierSourceDetail source={SAMPLE_SOURCE} />);

    expect(screen.getByText(/Not verified by Turva/)).toBeInTheDocument();
    expect(screen.getByText("EXR-CSCR-0042")).toBeInTheDocument();
    expect(screen.getByText("3.1")).toBeInTheDocument();
  });

  it("shows the checksum and who uploaded it", () => {
    renderWithMantine(
      <SupplierSourceDetail source={SAMPLE_SOURCE} uploadedBy={SAMPLE_SOURCE_HISTORY[0]} />,
    );

    expect(screen.getByText(SAMPLE_SOURCE.original.sha256)).toBeInTheDocument();
    expect(screen.getByText(/by Dr Anita Patel/)).toBeInTheDocument();
    // The upload's date and time, from its commit, never "Invalid date".
    expect(screen.getByText(/4 May 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/Invalid date/)).toBeNull();
    expect(screen.getByText("Word document, 47 KB")).toBeInTheDocument();
  });

  it("offers the download only when the page passes one", async () => {
    const onDownload = vi.fn();
    const { unmount } = renderWithMantine(<SupplierSourceDetail source={SAMPLE_SOURCE} />);
    expect(screen.queryByRole("button", { name: "Download the original" })).toBeNull();
    unmount();

    renderWithMantine(<SupplierSourceDetail source={SAMPLE_SOURCE} onDownload={onDownload} />);
    await userEvent.click(screen.getByRole("button", { name: "Download the original" }));

    expect(onDownload).toHaveBeenCalledOnce();
  });

  it("says why a download failed beside the button, in red", () => {
    const why = "Turva could not find this supplier's original whole in the safety file.";
    const { unmount } = renderWithMantine(
      <SupplierSourceDetail
        source={SAMPLE_SOURCE}
        onDownload={vi.fn()}
        downloadFailure={why}
      />,
    );

    const reason = screen.getByText(why);
    expect(reason).toBeVisible();
    // Said beside the button, not as a second alert: the page has the alert.
    expect(reason.closest('[role="alert"]')).toBeNull();
    unmount();

    // Nobody who may not download is told about a download.
    renderWithMantine(<SupplierSourceDetail source={SAMPLE_SOURCE} downloadFailure={why} />);
    expect(screen.queryByText(why)).toBeNull();
  });

  it("says a missing original plainly, and never offers its download", () => {
    renderWithMantine(<SupplierSourceDetail source={WITHDRAWN_SOURCE} onDownload={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("The original is not available");
    expect(screen.queryByRole("button", { name: "Download the original" })).toBeNull();
    expect(screen.getByText("Uploaded in error: the wrong release.")).toBeInTheDocument();
  });

  it("names blanks rather than leaving them empty", () => {
    renderWithMantine(
      <SupplierSourceDetail
        source={{ ...SAMPLE_SOURCE, supplier_reference: "", supplier_date: null }}
      />,
    );

    expect(screen.getAllByText("Not stated")).toHaveLength(2);
  });

  it("describes sizes and kinds for a reader", () => {
    expect(fileSize(900)).toBe("900 bytes");
    expect(fileSize(48213)).toBe("47 KB");
    expect(fileSize(3 * 1024 * 1024)).toBe("3.0 MB");
    expect(fileKind("application/pdf")).toBe("PDF");
  });
});
