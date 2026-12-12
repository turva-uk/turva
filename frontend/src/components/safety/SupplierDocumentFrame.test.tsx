import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import SupplierDocumentFrame, { FRAME_LABEL, HIGHLIGHT_NOTE } from "./SupplierDocumentFrame";
import type { PlacedBox } from "./supplierDocument";
import { SAMPLE_SUPPLIER_DOCUMENT, SAMPLE_SUPPLIER_PDF } from "@/test/safetyFile";
import { renderWithMantine } from "@/test/test-utils";

const pictureUrl = (picture: number) => `/pictures/${picture}`;

function frame() {
  return screen.getByRole("region", { name: FRAME_LABEL });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SupplierDocumentFrame", () => {
  it("has a heading above the frame, outside it, naming the frame", () => {
    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={null}
        pictureUrl={pictureUrl}
      />,
    );

    const heading = screen.getByRole("heading", {
      level: 2,
      name: "Supplier's documentation",
    });
    expect(frame()).toHaveAccessibleName("Supplier's documentation");
    expect(frame()).not.toContainElement(heading);
    expect(
      heading.compareDocumentPosition(frame()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the whole document in a frame the keyboard can reach", () => {
    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ tables: [1] }}
        pictureUrl={pictureUrl}
      />,
    );

    expect(frame()).toHaveAttribute("tabindex", "0");
    expect(
      within(frame()).getByText("Digital growth charts: clinical safety case report"),
    ).toBeVisible();
    expect(within(frame()).getByText("Centile shown for the wrong sex")).toBeVisible();
  });

  it("adds no words of its own, and no page headings", () => {
    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ tables: [1] }}
        pictureUrl={pictureUrl}
      />,
    );

    const words = SAMPLE_SUPPLIER_DOCUMENT.blocks
      .flatMap((block) =>
        block.kind === "paragraph"
          ? [block]
          : block.kind === "table"
            ? block.rows.flatMap((row) => row.cells.flatMap((cell) => cell.paragraphs))
            : [],
      )
      .flatMap((paragraph) => paragraph.pieces)
      .map((piece) => ("text" in piece ? piece.text : ""))
      .join("");
    expect(frame().textContent).toBe(words);
    expect(within(frame()).queryByRole("heading")).toBeNull();
  });

  it("keeps the supplier's bold and italic", () => {
    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={null}
        pictureUrl={pictureUrl}
      />,
    );

    expect(within(frame()).getByText("fictional").tagName).toBe("STRONG");
    expect(within(frame()).getByText("centile calculation service").tagName).toBe("EM");
  });

  it("highlights the tables a reading read", () => {
    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ tables: [1] }}
        pictureUrl={pictureUrl}
      />,
    );

    const [read, older] = within(frame()).getAllByRole("table");
    expect(read?.parentElement?.className).toMatch(/read/);
    expect(older?.parentElement?.className).not.toMatch(/read/);
  });

  it("highlights one row, and only that row", () => {
    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ table: 1, row: 1 }}
        pictureUrl={pictureUrl}
      />,
    );

    const rows = within(frame()).getAllByRole("row");
    const marked = rows.filter((row) => /read/.test(row.className));
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent("The API returns an incorrect centile");
  });

  it("opens scrolled to the start of the highlighted part", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const top =
        this.getAttribute("role") === "region"
          ? 100
          : this.hasAttribute("data-opens-here")
            ? 700
            : 0;
      return { top } as DOMRect;
    });

    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ table: 1, row: 1 }}
        pictureUrl={pictureUrl}
      />,
    );

    expect(frame().scrollTop).toBe(584);
  });

  it("leaves the CSO where they scrolled when the page draws again", () => {
    const { rerender } = renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ table: 1, row: 1 }}
        pictureUrl={pictureUrl}
      />,
    );
    frame().scrollTop = 42;

    // The same highlight, built afresh, as a page does on every draw.
    rerender(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ table: 1, row: 1 }}
        pictureUrl={pictureUrl}
      />,
    );

    expect(frame().scrollTop).toBe(42);
  });

  it("stays at the top when nothing is highlighted", () => {
    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={null}
        pictureUrl={pictureUrl}
      />,
    );

    expect(frame().scrollTop).toBe(0);
    expect(frame().querySelector("[data-opens-here]")).toBeNull();
  });

  it("draws a picture the server does not show as an empty box of its size", () => {
    renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={null}
        pictureUrl={pictureUrl}
      />,
    );

    const picture = frame().querySelector('img[src="/pictures/1"]');
    expect(picture).not.toBeNull();
    expect(picture).toHaveAttribute("alt", "");
    fireEvent.error(picture as Element);

    expect(frame().querySelector('img[src="/pictures/1"]')).toBeNull();
    expect(frame().querySelector('[aria-hidden="true"]')).not.toBeNull();
  });

  it("says when the document is loading, and why it could not load", () => {
    const { rerender } = renderWithMantine(
      <SupplierDocumentFrame document={null} highlight={null} pictureUrl={pictureUrl} />,
    );
    expect(frame()).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading the supplier's document")).toBeInTheDocument();

    rerender(
      <SupplierDocumentFrame
        document={null}
        error="Turva could not show the document."
        highlight={null}
        pictureUrl={pictureUrl}
      />,
    );
    expect(screen.getByText("Turva could not show the document.")).toBeVisible();
    expect(screen.queryByRole("region", { name: FRAME_LABEL })).toBeNull();
    // The heading stays, with the reason beneath it.
    expect(
      screen.getByRole("heading", { level: 2, name: "Supplier's documentation" }),
    ).toBeVisible();
  });

  it("says the extracted information is highlighted, outside the frame, only when it is", () => {
    const { rerender } = renderWithMantine(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ tables: [1] }}
        pictureUrl={pictureUrl}
      />,
    );
    const note = screen.getByText(HIGHLIGHT_NOTE);
    expect(frame()).not.toContainElement(note);

    rerender(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={{ table: 1, row: 99 }}
        pictureUrl={pictureUrl}
      />,
    );
    expect(screen.queryByText(HIGHLIGHT_NOTE)).toBeNull();

    rerender(
      <SupplierDocumentFrame
        document={SAMPLE_SUPPLIER_DOCUMENT}
        highlight={null}
        pictureUrl={pictureUrl}
      />,
    );
    expect(screen.queryByText(HIGHLIGHT_NOTE)).toBeNull();
  });

  describe("a PDF", () => {
    const tableBox: PlacedBox = { page: 2, box: [0.05, 0.2, 0.95, 0.52] };

    it("shows every page as a picture the server drew, each named for a screen reader", () => {
      renderWithMantine(
        <SupplierDocumentFrame
          document={SAMPLE_SUPPLIER_PDF}
          highlight={null}
          pictureUrl={pictureUrl}
        />,
      );

      const pages = within(frame()).getAllByRole("img");
      expect(pages.map((page) => page.getAttribute("src"))).toEqual([
        "/pictures/1",
        "/pictures/2",
        "/pictures/3",
      ]);
      expect(pages[1]).toHaveAccessibleName("Page 2 of 3");
      // Each page keeps its shape before it loads, so the frame opens in the right place.
      expect(pages[1]).toHaveAttribute("width", "842");
      expect(pages[1]).toHaveAttribute("height", "595");
      // Turva writes nothing on the pages.
      expect(frame().textContent).toBe("");
    });

    it("outlines what Turva read on its own page, and nowhere else", () => {
      renderWithMantine(
        <SupplierDocumentFrame
          document={SAMPLE_SUPPLIER_PDF}
          highlight={{ boxes: [tableBox] }}
          pictureUrl={pictureUrl}
        />,
      );

      const marked = frame().querySelectorAll("[data-opens-here]");
      expect(marked).toHaveLength(1);
      expect(screen.getByText(HIGHLIGHT_NOTE)).toBeVisible();
      const page = marked[0]?.parentElement;
      expect(page?.querySelector("img")).toHaveAttribute("src", "/pictures/2");
      expect(marked[0]).toHaveAttribute("aria-hidden", "true");
    });

    it("opens scrolled to the first box", () => {
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
        this: HTMLElement,
      ) {
        const top =
          this.getAttribute("role") === "region"
            ? 100
            : this.hasAttribute("data-opens-here")
              ? 900
              : 0;
        return { top } as DOMRect;
      });

      renderWithMantine(
        <SupplierDocumentFrame
          document={SAMPLE_SUPPLIER_PDF}
          highlight={{ boxes: [tableBox] }}
          pictureUrl={pictureUrl}
        />,
      );

      expect(frame().scrollTop).toBe(784);
    });

    it("draws an older reading's pages with no highlight, open at the first", () => {
      renderWithMantine(
        <SupplierDocumentFrame
          document={SAMPLE_SUPPLIER_PDF}
          highlight={{ tables: [1] }}
          pictureUrl={pictureUrl}
        />,
      );

      expect(frame().querySelector("[data-opens-here]")).toBeNull();
      expect(frame().scrollTop).toBe(0);
      expect(screen.queryByText(HIGHLIGHT_NOTE)).toBeNull();
    });

    it("keeps a page the server could not draw as an empty page of its shape", () => {
      renderWithMantine(
        <SupplierDocumentFrame
          document={SAMPLE_SUPPLIER_PDF}
          highlight={null}
          pictureUrl={pictureUrl}
        />,
      );

      const second = frame().querySelector('img[src="/pictures/2"]');
      fireEvent.error(second as Element);

      expect(frame().querySelector('img[src="/pictures/2"]')).toBeNull();
      expect(frame().querySelector("svg")).toHaveAttribute("viewBox", "0 0 842 595");
    });
  });
});
