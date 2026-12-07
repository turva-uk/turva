/**
 * ConflictSummary Component Stories
 *
 * Who saved a newer version, and how many of the person's changes still
 * need a decision.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import ConflictSummary from "./ConflictSummary";
import { SAMPLE_OKAFOR, SAMPLE_PATEL } from "./sampleConflict";

const meta: Meta<typeof ConflictSummary> = {
  title: "Forms/Markdown editor/Conflict summary",
  component: ConflictSummary,
  parameters: { layout: "padded" },
  args: { commits: [SAMPLE_OKAFOR, SAMPLE_PATEL], undecided: 2, onNextDecision: fn() },
};
export default meta;

type Story = StoryObj<typeof ConflictSummary>;

/** Two people saved, and two changes are still to decide. */
export const TwoToDecide: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Next decision" }));
    await expect(args.onNextDecision).toHaveBeenCalledOnce();
  },
};

export const OneToDecide: Story = { args: { commits: [SAMPLE_OKAFOR], undecided: 1 } };

/** Everything decided: no "Next decision". */
export const AllDecided: Story = { args: { undecided: 0 } };

export const DarkModeTwoToDecide: Story = { ...TwoToDecide, globals: { colorScheme: "dark" } };
export const DarkModeAllDecided: Story = { ...AllDecided, globals: { colorScheme: "dark" } };
