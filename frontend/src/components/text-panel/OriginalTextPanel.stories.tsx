/**
 * OriginalTextPanel Component Stories
 *
 * The original of a text, read-only, in a filled panel labelled "Original text".
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { BodyText } from "@/components/typography";
import OriginalTextPanel from "./OriginalTextPanel";
import { LONG_TEXT, SHORT_TEXT } from "./samples";

const meta: Meta<typeof OriginalTextPanel> = {
  title: "Text panels/Original text panel",
  component: OriginalTextPanel,
  parameters: { layout: "padded" },
};
export default meta;

type Story = StoryObj<typeof OriginalTextPanel>;

export const ShortText: Story = {
  render: () => (
    <OriginalTextPanel>
      <BodyText>{SHORT_TEXT}</BodyText>
    </OriginalTextPanel>
  ),
};

/** A long text, with an address too long for the panel, which wraps. */
export const LongText: Story = {
  render: () => (
    <OriginalTextPanel>
      <BodyText>{LONG_TEXT}</BodyText>
    </OriginalTextPanel>
  ),
};

export const DarkModeShortText: Story = {
  ...ShortText,
  globals: { colorScheme: "dark" },
};

export const DarkModeLongText: Story = {
  ...LongText,
  globals: { colorScheme: "dark" },
};
