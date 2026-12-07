/**
 * ItemDecision Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import ItemDecision from "./ItemDecision";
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
    await userEvent.click(canvas.getByRole("button", { name: "Record this decision" }));
    await expect(canvas.getByText("Say why this row is left out.")).toBeVisible();
  },
};

export const UnreadableToAcknowledge: Story = {
  args: { item: SAMPLE_UNREADABLE },
};

export const HazardLogUnavailable: Story = {
  args: { hazards: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByLabelText("Link it to a hazard already in the log"));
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
