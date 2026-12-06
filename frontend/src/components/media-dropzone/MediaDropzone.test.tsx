/**
 * MediaDropzone Component Tests
 *
 * The accepted types matter more than the appearance: this is the first
 * of two checks on what may be uploaded, the second being the server's
 * check of the file's own bytes. If they disagree, a CSO learns their
 * file was wrong only after sending it.
 */
import { screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import MediaDropzone from "./MediaDropzone";

/** The supplier documents upload's settings: Word or PDF, named as such. */
const supplierDocument = {
  accept: [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/pdf",
  ],
  label: "Drop a Word document or PDF, or click to browse",
};

function fileInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) throw new Error("No file input");
  return input;
}

describe("MediaDropzone", () => {
  it("invites a file", () => {
    renderWithMantine(<MediaDropzone onDrop={vi.fn()} {...supplierDocument} />);

    expect(
      screen.getByText("Drop a Word document or PDF, or click to browse"),
    ).toBeInTheDocument();
  });

  it("tells the browser which types it takes", () => {
    const { container } = renderWithMantine(
      <MediaDropzone onDrop={vi.fn()} {...supplierDocument} />,
    );

    expect(fileInput(container)).toHaveAttribute(
      "accept",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf",
    );
  });

  it("accepts another allow-list when given one", () => {
    // There is no default list: each caller names its own.
    const { container } = renderWithMantine(
      <MediaDropzone onDrop={vi.fn()} accept={["image/png"]} label="Drop an image" />,
    );

    expect(fileInput(container)).toHaveAttribute("accept", "image/png");
    expect(screen.getByText("Drop an image")).toBeInTheDocument();
  });

  it("can be disabled while another upload runs", () => {
    // Mantine marks the wrapper rather than the input, so the data
    // attribute is what carries the state.
    const { container } = renderWithMantine(
      <MediaDropzone onDrop={vi.fn()} disabled {...supplierDocument} />,
    );

    expect(container.querySelector("[data-disabled]")).toBeTruthy();
  });

  it("hands over an accepted file", async () => {
    const onDrop = vi.fn();
    const { container } = renderWithMantine(
      <MediaDropzone onDrop={onDrop} {...supplierDocument} />,
    );
    const input = fileInput(container);
    const file = new File(["%PDF-"], "safety-case.pdf", { type: "application/pdf" });

    Object.defineProperty(input, "files", { value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));

    await waitFor(() => {
      expect(onDrop).toHaveBeenCalledWith(file);
    });
  });

  it("reports a file of the wrong type rather than dropping it", async () => {
    const onDrop = vi.fn();
    const onReject = vi.fn();
    const { container } = renderWithMantine(
      <MediaDropzone onDrop={onDrop} onReject={onReject} {...supplierDocument} />,
    );
    const input = fileInput(container);
    const file = new File(["notes"], "notes.txt", { type: "text/plain" });

    Object.defineProperty(input, "files", { value: [file] });
    input.dispatchEvent(new Event("change", { bubbles: true }));

    await waitFor(() => {
      expect(onReject).toHaveBeenCalled();
    });
    expect(onDrop).not.toHaveBeenCalled();
  });
});
