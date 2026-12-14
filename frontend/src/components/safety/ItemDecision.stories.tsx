/**
 * ItemDecision Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import ItemDecision, { NOTHING_COPIED } from "./ItemDecision";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXCLUSION,
  SAMPLE_PROMOTION,
  SAMPLE_UNREADABLE,
} from "@/test/safetyFile";

const meta: Meta<typeof ItemDecision> = {
  title: "Safety/Item decision",
  component: ItemDecision,
  parameters: { layout: "padded" },
  args: {
    item: SAMPLE_CANDIDATE,
    canDecide: true,
    latest: true,
    hazards: [
      { id: "HAZ-001", title: "Severe reading is not escalated" },
      { id: "HAZ-002", title: "Another patient's record is shown" },
    ],
    onDecide: fn(),
    onPromote: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof ItemDecision>;

export const RowToDecide: Story = {};

export const LeavingItOut: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("Leave it out, with a reason"));
    await userEvent.click(canvas.getByRole("button", { name: "Save this decision" }));
    await expect(canvas.getByText("Say why this row is left out.")).toBeVisible();
  },
};

/** An item Turva could not read: the same choices, saying nothing is copied into a new hazard. */
export const UnreadableToDecide: Story = {
  args: { item: SAMPLE_UNREADABLE },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(NOTHING_COPIED)).toBeVisible();
  },
};

/** An unreadable item added as two hazards, which can give another. */
export const UnreadableAddedTwice: Story = {
  args: {
    item: SAMPLE_UNREADABLE,
    standing: {
      item: "U-001",
      decision: "promoted",
      hazards: ["HAZ-005", "HAZ-006"],
      opened_version: "d".repeat(40),
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "Add another hazard from U-001" }),
    ).toBeVisible();
  },
};

export const HazardLogUnavailable: Story = {
  args: { hazards: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("Link it to hazards already in the log"));
    await expect(canvas.getByText(/could not load the hazard log/)).toBeVisible();
  },
};

export const Decided: Story = {
  args: { standing: SAMPLE_EXCLUSION },
};

export const DecidedForAReader: Story = {
  args: { standing: SAMPLE_PROMOTION, canDecide: false },
};

export const OlderReading: Story = {
  args: { latest: false },
};

export const Saving: Story = {
  args: { saving: true },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
