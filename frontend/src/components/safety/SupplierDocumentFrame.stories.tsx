/**
 * SupplierDocumentFrame Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import SupplierDocumentFrame, { FRAME_LABEL } from "./SupplierDocumentFrame";
import { itemHighlight, readingHighlight } from "./supplierDocument";
import {
  PDF_EXTRACTION,
  SAMPLE_SUPPLIER_DOCUMENT,
  SAMPLE_SUPPLIER_PDF,
} from "@/test/safetyFile";
import type { SupplierDocument } from "@/lib/safety";

/** A fictional picture, as the server would send it: a plain PNG. */
const PICTURE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="#cbb9fd"/><circle cx="60" cy="60" r="36" fill="#6741d9"/></svg>',
  );

/** A picture the server does not show: the request fails. */
const NOT_SHOWN = "data:image/png;base64,AAAA";

/** The sample, with more of the document around it, so the frame has room to scroll. */
const LONG_DOCUMENT: SupplierDocument = {
  ...SAMPLE_SUPPLIER_DOCUMENT,
  blocks: [
    ...SAMPLE_SUPPLIER_DOCUMENT.blocks.slice(0, 3),
    ...Array.from({ length: 12 }, (_, index) => ({
      kind: "paragraph" as const,
      pieces: [
        {
          text: `Section 1.${index + 1} describes how the fictional service is used, so the hazard log reads in context.`,
          bold: false,
          italic: false,
        },
      ],
      heading: null,
      list_level: null,
    })),
    ...SAMPLE_SUPPLIER_DOCUMENT.blocks.slice(3),
  ],
};

/**
 * A fictional PDF page, as the server would draw it: a white landscape page
 * with a title and, on page 2, a ruled hazard table where the sample
 * reading's boxes sit.
 */
function pdfPage(number: number): string {
  const rows = [0.2, 0.28, 0.36, 0.44, 0.52]
    .map((y) => `<line x1="42" x2="800" y1="${y * 595}" y2="${y * 595}" stroke="#555"/>`)
    .join("");
  const table =
    number === 2
      ? `${rows}<line x1="42" x2="42" y1="119" y2="309" stroke="#555"/><line x1="800" x2="800" y1="119" y2="309" stroke="#555"/>`
      : "";
  return (
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="842" height="595"><rect width="842" height="595" fill="#fff"/><text x="42" y="60" font-family="sans-serif" font-size="20" fill="#222">Fictional supplier report, page ${number}</text>${table}</svg>`,
    )
  );
}

const [PDF_ROW] = PDF_EXTRACTION.candidates;

const meta: Meta<typeof SupplierDocumentFrame> = {
  title: "Safety/Supplier document frame",
  component: SupplierDocumentFrame,
  parameters: { layout: "padded" },
  args: {
    document: SAMPLE_SUPPLIER_DOCUMENT,
    highlight: { tables: [1] },
    pictureUrl: () => PICTURE,
  },
};

export default meta;
type Story = StoryObj<typeof SupplierDocumentFrame>;

export const TheTableTurvaRead: Story = {
  play: async ({ canvasElement }) => {
    const frame = within(canvasElement).getByRole("region", { name: FRAME_LABEL });
    await expect(within(frame).getByText("The API returns an incorrect centile")).toBeVisible();
    // Turva adds no words of its own inside the frame.
    await expect(frame).not.toHaveTextContent(/Table 1|Not read/);
  },
};

export const OpensAtTheTableInALongDocument: Story = {
  args: { document: LONG_DOCUMENT },
  play: async ({ canvasElement }) => {
    const frame = within(canvasElement).getByRole("region", { name: FRAME_LABEL });
    await waitFor(() => expect(frame.scrollTop).toBeGreaterThan(0));
  },
};

export const OneRowTurvaRead: Story = {
  args: { document: LONG_DOCUMENT, highlight: { table: 1, row: 1 } },
};

export const MergedCellsAndAPictureInACell: Story = {
  args: { highlight: { tables: [2] } },
};

export const APictureTurvaDoesNotShow: Story = {
  args: { pictureUrl: (picture: number) => (picture === 1 ? NOT_SHOWN : PICTURE) },
};

export const NoHighlight: Story = {
  args: { highlight: null },
};

export const APdfWithTheTableTurvaRead: Story = {
  args: {
    document: SAMPLE_SUPPLIER_PDF,
    highlight: readingHighlight(PDF_EXTRACTION.table.locator),
    pictureUrl: pdfPage,
  },
  play: async ({ canvasElement }) => {
    const frame = within(canvasElement).getByRole("region", { name: FRAME_LABEL });
    await expect(within(frame).getAllByRole("img")).toHaveLength(3);
    // Turva writes nothing on the pages.
    await expect(frame).toHaveTextContent(/^$/);
  },
};

export const APdfRow: Story = {
  args: {
    document: SAMPLE_SUPPLIER_PDF,
    highlight: PDF_ROW
      ? itemHighlight(SAMPLE_SUPPLIER_PDF, PDF_EXTRACTION.table.locator, PDF_ROW)
      : null,
    pictureUrl: pdfPage,
  },
};

export const AnOlderPdfReadingWithNoBoxes: Story = {
  args: { document: SAMPLE_SUPPLIER_PDF, highlight: { tables: [1] }, pictureUrl: pdfPage },
};

export const APdfPageTurvaCouldNotDraw: Story = {
  args: {
    document: SAMPLE_SUPPLIER_PDF,
    highlight: null,
    pictureUrl: (page: number) => (page === 1 ? NOT_SHOWN : pdfPage(page)),
  },
};

export const CouldNotLoad: Story = {
  args: {
    document: null,
    error:
      "Turva could not find this supplier's original whole in the safety file, so it is not shown.",
  },
};

export const Loading: Story = {
  args: { document: null },
};

export const DarkMode: Story = {
  args: { document: LONG_DOCUMENT, highlight: { table: 1, row: 1 } },
  globals: { colorScheme: "dark" },
};

export const APdfInDarkMode: Story = {
  args: {
    document: SAMPLE_SUPPLIER_PDF,
    highlight: readingHighlight(PDF_EXTRACTION.table.locator),
    pictureUrl: pdfPage,
  },
  globals: { colorScheme: "dark" },
};
