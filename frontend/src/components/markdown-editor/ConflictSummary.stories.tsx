/**
 * ConflictSummary Component Stories
 *
 * Who saved a newer version, and how many of the person's changes still
 * need a decision.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import ConflictSummary from "./ConflictSummary";
import { SAMPLE_OKAFOR, SAMPLE_PATEL } from "./sampleConflict";

const meta: Meta<typeof ConflictSummary> = {
  title: "Forms/Markdown editor/Conflict summary",
  component: ConflictSummary,
  parameters: { layout: "padded" },
  args: { commits: [SAMPLE_OKAFOR, SAMPLE_PATEL], undecided: 2 },
};
export default meta;

type Story = StoryObj<typeof ConflictSummary>;

/** Two people saved, and two changes are still to decide. No button jumps between them. */
export const TwoToDecide: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "2 parts still need your decision.",
    );
    await expect(within(canvasElement).queryByRole("button")).not.toBeInTheDocument();
  },
};

export const OneToDecide: Story = { args: { commits: [SAMPLE_OKAFOR], undecided: 1 } };

/** Everything decided. */
export const AllDecided: Story = { args: { undecided: 0 } };

export const DarkModeTwoToDecide: Story = { ...TwoToDecide, globals: { colorScheme: "dark" } };
export const DarkModeAllDecided: Story = { ...AllDecided, globals: { colorScheme: "dark" } };
