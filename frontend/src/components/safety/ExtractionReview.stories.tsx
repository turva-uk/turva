/**
 * ExtractionReview Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import ExtractionReview from "./ExtractionReview";
import { SAMPLE_EXTRACTION, SCANNED_EXTRACTION, samplePreview } from "@/test/safetyFile";

const meta: Meta<typeof ExtractionReview> = {
  title: "Safety/Extraction review",
  component: ExtractionReview,
  parameters: { layout: "padded" },
  args: {
    extraction: SAMPLE_EXTRACTION,
    previewAssessment: samplePreview,
    onColumnMapChange: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof ExtractionReview>;

export const Default: Story = {};

export const MapFixed: Story = {
  args: { onColumnMapChange: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("combobox")).toBeNull();
    await expect(canvas.getByRole("table", { name: "Field names extraction" })).toBeVisible();
  },
};

export const UnsupportedMapping: Story = {
  args: {
    extraction: {
      ...SAMPLE_EXTRACTION,
      column_map: { ...SAMPLE_EXTRACTION.column_map, cause: 99 },
    },
  },
  play: async ({ canvasElement, args }) => {
    const field = within(canvasElement).getByRole("combobox", { name: "Cause" });
    await expect(field).toHaveValue("Unsupported column: 99");
    await expect(args.onColumnMapChange).not.toHaveBeenCalled();
    await userEvent.click(field);
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("option", { name: "None" }),
    );
    await expect(args.onColumnMapChange).toHaveBeenLastCalledWith({
      ...SAMPLE_EXTRACTION.column_map,
      cause: null,
    });
  },
};

export const ScannedDocument: Story = {
  args: { extraction: SCANNED_EXTRACTION },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/could not read a hazard table in this document/),
    ).toBeVisible();
  },
};

export const Disabled: Story = {
  args: { disabled: true },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
