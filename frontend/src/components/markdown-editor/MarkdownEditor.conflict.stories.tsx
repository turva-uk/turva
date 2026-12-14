/**
 * MarkdownEditor after a conflict: the newer version, opened whole, with
 * the person's changes carried over for them to decide and other people's
 * changes labelled. Each story is fictional and saves nothing.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Stack } from "@mantine/core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { StoryNote } from "@/stories/variants";
import MarkdownEditor, { type DocumentEditorProps } from "./MarkdownEditor";
import {
  SAMPLE_CLASH_CONFLICT,
  SAMPLE_CONFLICT,
  SAMPLE_CONFLICT_BLOCKS,
  SAMPLE_LONG_CONFLICT,
  SAMPLE_LONG_CONFLICT_BLOCKS,
} from "./sampleConflict";

/** The editor holding a conflict, the form these stories show. */
function ConflictMarkdownEditor(props: DocumentEditorProps) {
  return <MarkdownEditor {...props} />;
}

const meta: Meta<typeof ConflictMarkdownEditor> = {
  title: "Forms/Markdown editor/Conflict",
  component: ConflictMarkdownEditor,
  parameters: { layout: "padded" },
  args: {
    label: "Clinical safety case report",
    blocks: SAMPLE_CONFLICT_BLOCKS,
    conflict: SAMPLE_CONFLICT,
    onDraftChange: fn(),
  },
  decorators: [
    (Story) => (
      <Stack>
        <Story />
        <StoryNote>
          Fictional document and people. Deciding here saves nothing and records no clinical
          approval.
        </StoryNote>
      </Stack>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ConflictMarkdownEditor>;

/** Two of the person's changes to decide, and two of other people's, labelled. */
export const Conflict: Story = {};

async function changeOf(canvasElement: HTMLElement, id: number): Promise<HTMLElement> {
  return waitFor(() => {
    const change = canvasElement.querySelector<HTMLElement>(
      `[data-carried-change="${String(id)}"]`,
    );

    if (!change || within(change).queryAllByRole("button").length === 0) {
      throw new Error(`No carried-over change ${String(id)}`);
    }

    return change;
  });
}

/** The first change kept and the second dropped: each says what was decided. */
export const EachDecisionMade: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(await changeOf(canvasElement, 0)).getByRole("button", { name: "Keep" }),
    );
    await userEvent.click(
      within(await changeOf(canvasElement, 1)).getByRole("button", { name: "Drop" }),
    );
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Nothing of yours needs a decision.",
    );
  },
};

/** The first change opened to edit, with the text it replaces above it. */
export const Editing: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(await changeOf(canvasElement, 0)).getByRole("button", { name: "Edit" }),
    );
    await expect(
      within(await changeOf(canvasElement, 0)).getByText("Original text"),
    ).toBeInTheDocument();
  },
};

/** A long document: the summary stays in view, and "Next decision" finds the change. */
export const LongDocument: Story = {
  args: { blocks: SAMPLE_LONG_CONFLICT_BLOCKS, conflict: SAMPLE_LONG_CONFLICT },
};

/** At phone width, 360 pixels: nothing overflows sideways. */
export const PhoneWidth: Story = {
  decorators: [
    (Story) => (
      <Box maw={360}>
        <Story />
      </Box>
    ),
  ],
};

/** A part both people changed, beside the person's other change: decide each. */
export const Clash: Story = { args: { conflict: SAMPLE_CLASH_CONFLICT } };

/** The clash edited: the person's version above, the newer version's text to edit. */
export const ClashEditing: Story = {
  args: { conflict: SAMPLE_CLASH_CONFLICT },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(await changeOf(canvasElement, 1)).getByRole("button", { name: "Edit" }),
    );
    await expect(
      within(await changeOf(canvasElement, 1)).getByText("Your version"),
    ).toBeInTheDocument();
  },
};

/** The clash at phone width: the switch stacks, and nothing overflows. */
export const ClashPhoneWidth: Story = {
  ...PhoneWidth,
  args: { conflict: SAMPLE_CLASH_CONFLICT },
};

export const DarkModeConflict: Story = { ...Conflict, globals: { colorScheme: "dark" } };
export const DarkModeEachDecisionMade: Story = {
  ...EachDecisionMade,
  globals: { colorScheme: "dark" },
};
export const DarkModePhoneWidth: Story = { ...PhoneWidth, globals: { colorScheme: "dark" } };
export const DarkModeClash: Story = { ...Clash, globals: { colorScheme: "dark" } };
