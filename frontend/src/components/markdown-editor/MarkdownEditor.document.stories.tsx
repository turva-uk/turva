/**
 * MarkdownEditor Storybook Stories: a document opened block by block
 *
 * The parts the editor cannot keep exactly are locked, under Turva's note,
 * and changed only by unlocking them. Not yet on a page: the document
 * editor that saves through Turva's API comes later.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Stack } from "@mantine/core";

import { StoryNote } from "@/stories/variants";
import MarkdownEditor, { type DocumentEditorProps } from "./MarkdownEditor";
import {
  SAMPLE_CALLOUT_BLOCKS,
  SAMPLE_DOCUMENT_BLOCKS,
  SAMPLE_HTML_PART,
  SAMPLE_PLAIN_PART,
} from "./sampleDocument";

/** The editor holding a document, the form these stories show. */
function DocumentMarkdownEditor(props: DocumentEditorProps) {
  return <MarkdownEditor {...props} />;
}

const meta: Meta<typeof DocumentMarkdownEditor> = {
  title: "Forms/Markdown editor/Document",
  component: DocumentMarkdownEditor,
  parameters: { layout: "padded" },
  args: {
    label: "Clinical safety case report",
    blocks: SAMPLE_DOCUMENT_BLOCKS,
    onDraftChange: fn(),
  },
  decorators: [
    (Story) => (
      <Stack>
        <Story />
        <StoryNote>
          Fictional document. Editing it here saves nothing and records no clinical approval.
        </StoryNote>
      </Stack>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof DocumentMarkdownEditor>;

function partOf(
  canvasElement: HTMLElement,
  kind: "locked" | "unlocked",
  id: number,
): HTMLElement {
  const part = canvasElement.querySelector<HTMLElement>(`[data-${kind}-part="${String(id)}"]`);

  if (!part) throw new Error(`No ${kind} part ${String(id)}`);

  return part;
}

/** A part stands apart from the text round it: 5px above and 15px below. */
async function expectSetApart(part: HTMLElement): Promise<void> {
  const style = getComputedStyle(part);

  await expect(style.paddingTop).toBe("5px");
  await expect(style.paddingBottom).toBe("15px");
}

async function askToUnlock(canvasElement: HTMLElement, id: number): Promise<HTMLElement> {
  const part = await waitFor(() => partOf(canvasElement, "locked", id));

  await userEvent.click(await within(part).findByRole("button", { name: "Unlock to edit" }));

  return within(canvasElement.ownerDocument.body).findByRole("dialog", {
    name: "Unlock this part?",
  });
}

/** Editable text, the template's note, and two locked parts. */
export const Document: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getAllByText("This part is locked")).toHaveLength(2));
    await expect(
      canvas.getByRole("textbox", { name: "Clinical safety case report" }),
    ).toHaveTextContent("acceptable");
    await expect(canvasElement.querySelector("textarea")).toBeNull();
    await expectSetApart(partOf(canvasElement, "locked", SAMPLE_HTML_PART));
  },
};

/**
 * "Unlock to edit" on a part with words the editor cannot show, an image's
 * description: the pop-up names them. Its other words are copied.
 */
export const UnlockPopUpWithLostWords: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await askToUnlock(canvasElement, SAMPLE_HTML_PART);

    await expect(within(dialog).getByTestId("lost-words")).toHaveTextContent(
      "Officer's, signature",
    );
  },
};

/** "Unlock to edit" on a part whose words all survive: the pop-up only warns. */
export const UnlockPopUp: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await askToUnlock(canvasElement, SAMPLE_PLAIN_PART);

    await expect(within(dialog).queryByTestId("lost-words")).toBeNull();
  },
};

/** An unlocked part: the original above, read-only, and the editor's copy below. */
export const UnlockedPart: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await askToUnlock(canvasElement, SAMPLE_PLAIN_PART);

    await userEvent.click(within(dialog).getByRole("button", { name: "Unlock and edit" }));

    const part = await waitFor(() => partOf(canvasElement, "unlocked", SAMPLE_PLAIN_PART));

    await expect(
      await within(part).findByRole("group", { name: "Original text" }),
    ).toBeVisible();
    await expect(within(part).getByRole("group", { name: "Edited text" })).toHaveTextContent(
      "Reviewed at the fictional safety board in March.",
    );
    await expect(
      within(part).getByRole("checkbox", { name: "I have checked this part" }),
    ).not.toBeChecked();
    await expectSetApart(part);
  },
};

/** Callouts of each type, drawn as boxes: the title shown, the body edited as text. */
export const Callouts: Story = {
  args: { blocks: SAMPLE_CALLOUT_BLOCKS },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelectorAll("[data-callout]")).toHaveLength(6),
    );
    await expect(within(canvasElement).queryByText("This part is locked")).toBeNull();
    await expect(canvasElement).toHaveTextContent(
      "How risk is derived (folded on the published page)",
    );
  },
};

/** A document the server cannot open for editing: the loud failure, and no editor. */
export const CannotOpen: Story = {
  args: { blocks: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toHaveTextContent(
      "This document cannot be edited",
    );
  },
};

/** Read-only, as for somebody who may read the file but not write it: nothing is offered. */
export const ReadOnly: Story = {
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getAllByText("This part is locked")).toHaveLength(2));
    await expect(canvas.queryByRole("button", { name: "Unlock to edit" })).toBeNull();
  },
};

export const DocumentDarkMode: Story = { ...Document, globals: { colorScheme: "dark" } };

export const UnlockPopUpWithLostWordsDarkMode: Story = {
  ...UnlockPopUpWithLostWords,
  globals: { colorScheme: "dark" },
};

export const UnlockedPartDarkMode: Story = {
  ...UnlockedPart,
  globals: { colorScheme: "dark" },
};

export const CalloutsDarkMode: Story = { ...Callouts, globals: { colorScheme: "dark" } };
