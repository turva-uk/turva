/**
 * SupplierDocumentFrame Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import SupplierDocumentFrame, { FRAME_LABEL } from "./SupplierDocumentFrame";
import { SAMPLE_SUPPLIER_DOCUMENT } from "@/test/safetyFile";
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
