/**
 * MarkdownBlockEditor Storybook Stories
 *
 * "Edit Markdown", for technical people: one locked part's exact Markdown
 * in a text box, then the part as edited, with its tick box. Not yet on a
 * page: the document editor that saves through Turva's API comes later.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import MarkdownBlockEditor, { EditedMarkdownPart } from "./MarkdownBlockEditor";
import { SAMPLE_DOCUMENT_BLOCKS, SAMPLE_HTML_PART } from "./sampleDocument";

const STORED = SAMPLE_DOCUMENT_BLOCKS[SAMPLE_HTML_PART]?.text ?? "";
const WRITTEN =
  '<div class="sign-off">Signed for the fictional Riverbank and Hillside deployments.</div>';

const meta: Meta<typeof MarkdownBlockEditor> = {
  title: "Forms/Markdown editor/Markdown block editor",
  component: MarkdownBlockEditor,
  parameters: { layout: "padded" },
  args: { value: STORED, onDone: fn(), onCancel: fn() },
};

export default meta;
type Story = StoryObj<typeof MarkdownBlockEditor>;
type EditedStory = StoryObj<typeof EditedMarkdownPart>;

/** The text box, opened on a locked part's stored Markdown. */
export const TextBox: Story = {};

/** Editing rights gone while the box was open: what was typed stays, frozen. */
export const TextBoxReadOnly: Story = { args: { readOnly: true } };

const edited: EditedStory = {
  render: (args) => <EditedMarkdownPart {...args} />,
  args: {
    original: STORED,
    markdown: WRITTEN,
    checked: false,
    onCheckedChange: fn(),
    onEditAgain: fn(),
    onPutBack: fn(),
  },
};

/** After "Done": the original drawn, the new Markdown as written, and the tick box. */
export const Edited: EditedStory = edited;

/** A save was tried before the box was ticked. */
export const EditedUnticked: EditedStory = {
  ...edited,
  args: { ...edited.args, error: "Tick this box once you have checked this part." },
};

export const TextBoxDarkMode: Story = { ...TextBox, globals: { colorScheme: "dark" } };

export const TextBoxReadOnlyDarkMode: Story = {
  ...TextBoxReadOnly,
  globals: { colorScheme: "dark" },
};

export const EditedDarkMode: EditedStory = { ...Edited, globals: { colorScheme: "dark" } };

export const EditedUntickedDarkMode: EditedStory = {
  ...EditedUnticked,
  globals: { colorScheme: "dark" },
};
