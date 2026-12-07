/**
 * ChangeMark Component Stories
 *
 * A stretch of a document marked as changed after a save met a newer
 * version: a tinted strip holding Turva's words and buttons, the document's
 * text beneath it, and a bar down the left edge in the colour of whose
 * change it is.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { Box, Button } from "@mantine/core";
import { expect, within } from "storybook/test";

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

/** A part both people changed, which the person must decide. */
export const Clash: Story = {
  args: { tone: "clash", label: "You both changed this: decide before saving" },
};

/**
 * A full strip: the label, Turva's words under it, and the buttons beside
 * it, all apart from the document's text beneath.
 */
export const WithDetailAndButtons: Story = {
  args: {
    tone: "mine",
    label: "Your change, carried over",
    detail: (
      <BodyText>
        Keep your change, drop it to keep the newer version&apos;s text, or edit it.
      </BodyText>
    ),
    actions: (
      <>
        <Button variant="outline" size="sm">
          Keep
        </Button>
        <Button variant="outline" size="sm">
          Drop
        </Button>
        <Button variant="outline" size="sm">
          Edit
        </Button>
      </>
    ),
  },
};

/** On a phone the buttons go beneath the label, and nothing runs off the side. */
export const WithDetailAndButtonsNarrow: Story = {
  ...WithDetailAndButtons,
  render: (args) => (
    <Box maw={358}>
      <ChangeMark {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const label = canvas.getByText("Your change, carried over").getBoundingClientRect();
    const keep = canvas.getByRole("button", { name: "Keep" }).getBoundingClientRect();
    const part = canvas.getByRole("group");

    await expect(keep.top).toBeGreaterThan(label.bottom);
    await expect(part.scrollWidth).toBeLessThanOrEqual(part.clientWidth);
  },
};

/** A long label wraps inside the strip. */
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
export const DarkModeClash: Story = { ...Clash, globals: { colorScheme: "dark" } };
export const DarkModeWithDetailAndButtons: Story = {
  ...WithDetailAndButtons,
  globals: { colorScheme: "dark" },
};
