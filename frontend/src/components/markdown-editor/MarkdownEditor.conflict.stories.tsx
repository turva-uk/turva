/**
 * MarkdownEditor after a conflict: the newer version, opened whole, with
 * the person's changes carried over for them to decide and other people's
 * changes labelled. Each story is fictional and saves nothing.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Stack } from "@mantine/core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { StoryNote } from "@/stories/variants";
import MarkdownEditor, { type DocumentDraft, type DocumentEditorProps } from "./MarkdownEditor";
import {
  SAMPLE_CLASH_CONFLICT,
  SAMPLE_CONFLICT,
  SAMPLE_CONFLICT_BLOCKS,
  SAMPLE_EVERY_PART,
  SAMPLE_EVERY_PART_BLOCKS,
  SAMPLE_LONG_CONFLICT,
  SAMPLE_LONG_CONFLICT_BLOCKS,
} from "./sampleConflict";

/** The draft spy of the story that tries a save, so its play can try one. */
const onEveryPartDraft = fn<(draft: DocumentDraft) => void>();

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

/**
 * Every kind of part in one document: the person's change and deletion,
 * each to check; a clash, and a clash in a locked part, which
 * cannot be edited; and somebody else's change and deletion, labelled.
 */
export const EveryKindOfPart: Story = {
  args: { blocks: SAMPLE_EVERY_PART_BLOCKS, conflict: SAMPLE_EVERY_PART },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getAllByRole("radiogroup", { name: "Choose which to keep" })).toHaveLength(
        4,
      ),
    );
    await expect(canvas.getByRole("radio", { name: "Keep your deletion" })).toBeInTheDocument();
    await expect(canvas.getAllByRole("radio", { name: /^Edit/ })).toHaveLength(2);
    await expect(
      canvas.getByRole("group", { name: /^Changed by Dr Anita Patel, / }),
    ).toHaveTextContent("March and June");
    // Every deletion shows its text struck through: somebody else's and the person's.
    const theirDeletion = canvas.getByRole("group", { name: /^Deleted by Joseph Okafor, / });
    await expect(within(theirDeletion).getByTestId("deleted-text")).toHaveTextContent(
      "See the hazard log.",
    );
    await expect(canvas.getAllByTestId("deleted-text").length).toBeGreaterThan(1);
    await expect(canvas.queryByText(/^Deleted$/)).toBeNull();
  },
};

async function changeOf(canvasElement: HTMLElement, id: number): Promise<HTMLElement> {
  return waitFor(() => {
    const change = canvasElement.querySelector<HTMLElement>(
      `[data-carried-change="${String(id)}"]`,
    );

    if (!change || within(change).queryAllByRole("radio").length === 0) {
      throw new Error(`No carried-over change ${String(id)}`);
    }

    return change;
  });
}

/** The first change kept and the second dropped: each shows the choice made. */
export const EachDecisionMade: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(await changeOf(canvasElement, 0)).getByRole("radio", { name: "Keep your change" }),
    );
    await userEvent.click(
      within(await changeOf(canvasElement, 1)).getByRole("radio", {
        name: "Undo your change",
      }),
    );
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      "Nothing of yours needs a decision.",
    );
  },
};

/** The first change opened to edit, under its choices. */
export const Editing: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(await changeOf(canvasElement, 0)).getByRole("radio", { name: "Edit your change" }),
    );
    await expect(
      within(await changeOf(canvasElement, 0)).getByRole("group", { name: "Edit your change" }),
    ).toBeInTheDocument();
  },
};

/** A long document: the summary stays in view as the person scrolls. */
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

/** The clash edited: the person's own version, to edit under the choices. */
export const ClashEditing: Story = {
  args: { conflict: SAMPLE_CLASH_CONFLICT },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(await changeOf(canvasElement, 1)).getByRole("radio", {
        name: "Edit your version",
      }),
    );
    await expect(
      within(await changeOf(canvasElement, 1)).getByRole("group", {
        name: "Edit your version",
      }),
    ).toBeInTheDocument();
  },
};

/**
 * Every kind of part after Save was pressed with nothing chosen: nothing
 * is saved, and each card still to decide says "Choose which to keep." in
 * red, as a form field's clash does, until a choice is made. Somebody
 * else's change and deletion need no choice, so say nothing.
 */
export const EveryKindOfPartNotYetChosen: Story = {
  args: {
    blocks: SAMPLE_EVERY_PART_BLOCKS,
    conflict: SAMPLE_EVERY_PART,
    onDraftChange: onEveryPartDraft,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvas.getAllByRole("radiogroup", { name: "Choose which to keep" })).toHaveLength(
        4,
      ),
    );
    // As pressing Save does.
    await expect(() => onEveryPartDraft.mock.lastCall?.[0].prepareSave()).toThrow(
      "Nothing was saved. 4 parts still need your decision.",
    );
    await waitFor(() => expect(canvas.getAllByText("Choose which to keep.")).toHaveLength(4));
  },
};

/** The clash at phone width: nothing overflows. */
export const ClashPhoneWidth: Story = {
  ...PhoneWidth,
  args: { conflict: SAMPLE_CLASH_CONFLICT },
};

export const DarkModeConflict: Story = { ...Conflict, globals: { colorScheme: "dark" } };
export const DarkModeEveryKindOfPart: Story = {
  ...EveryKindOfPart,
  globals: { colorScheme: "dark" },
};
export const DarkModeEveryKindOfPartNotYetChosen: Story = {
  ...EveryKindOfPartNotYetChosen,
  globals: { colorScheme: "dark" },
};
export const DarkModeEachDecisionMade: Story = {
  ...EachDecisionMade,
  globals: { colorScheme: "dark" },
};
export const DarkModePhoneWidth: Story = { ...PhoneWidth, globals: { colorScheme: "dark" } };
export const DarkModeClash: Story = { ...Clash, globals: { colorScheme: "dark" } };
