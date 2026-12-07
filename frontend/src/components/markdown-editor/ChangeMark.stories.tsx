/**
 * ChangeMark Component Stories
 *
 * A stretch of a document marked as changed after a save met a newer
 * version: a bar down its left edge, and a label saying whose change it is.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { BodyText } from "@/components/typography";
import ChangeMark from "./ChangeMark";

const meta: Meta<typeof ChangeMark> = {
  title: "Forms/Markdown editor/Change mark",
  component: ChangeMark,
  parameters: { layout: "padded" },
  args: {
    children: (
      <BodyText>This report covers BP@Home, a fictional blood pressure service.</BodyText>
    ),
  },
};
export default meta;

type Story = StoryObj<typeof ChangeMark>;

/** The person's own change, carried over onto the newer version. */
export const Mine: Story = { args: { tone: "mine", label: "Your change, carried over" } };

/** Somebody else's change. */
export const Theirs: Story = {
  args: { tone: "theirs", label: "Changed by Joseph Okafor, 7 Dec 2026, 14:20" },
};

/** A change the person has decided. */
export const Decided: Story = {
  args: { tone: "decided", label: "Your change, carried over: kept" },
};

/** A long label wraps under the bar. */
export const LongLabel: Story = {
  args: {
    tone: "theirs",
    label:
      "Changed by Dr Alexandra Featherstonehaugh-Montgomery-Smythe, 7 Dec 2026, 14:20, in a fictional save",
  },
};

export const DarkModeMine: Story = { ...Mine, globals: { colorScheme: "dark" } };
export const DarkModeTheirs: Story = { ...Theirs, globals: { colorScheme: "dark" } };
export const DarkModeDecided: Story = { ...Decided, globals: { colorScheme: "dark" } };
