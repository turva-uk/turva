/**
 * EditedTextPanel Component Stories
 *
 * The copy being edited, in an outlined panel labelled "Edited text (text causing formatting issues removed)".
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import MarkdownEditor from "@/components/markdown-editor";
import { opened } from "@/components/markdown-editor/sampleDocument";
import EditedTextPanel from "./EditedTextPanel";
import { LONG_TEXT, SHORT_TEXT } from "./samples";

const meta: Meta<typeof EditedTextPanel> = {
  title: "Text panels/Edited text panel",
  component: EditedTextPanel,
  parameters: { layout: "padded" },
};
export default meta;

type Story = StoryObj<typeof EditedTextPanel>;

export const ShortText: Story = {
  render: () => (
    <EditedTextPanel>
      <MarkdownEditor label="Part 3" blocks={[opened(0, SHORT_TEXT)]} onDraftChange={fn()} />
    </EditedTextPanel>
  ),
};

/** A long text, with an address too long for the panel, which wraps. */
export const LongText: Story = {
  render: () => (
    <EditedTextPanel>
      <MarkdownEditor label="Part 3" blocks={[opened(0, LONG_TEXT)]} onDraftChange={fn()} />
    </EditedTextPanel>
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
