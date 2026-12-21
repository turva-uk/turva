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
import type { OpenedBlock } from "./blocks";
import MarkdownEditor, { type DocumentEditorProps } from "./MarkdownEditor";
import {
  SAMPLE_CALLOUT_BLOCKS,
  SAMPLE_PLAIN_CALLOUT_BLOCKS,
  SAMPLE_DOCUMENT_BLOCKS,
  SAMPLE_HTML_PART,
  SAMPLE_PLAIN_PART,
} from "./sampleDocument";

/** The editor holding a document, the form these stories show. */
function DocumentMarkdownEditor(props: DocumentEditorProps) {
  return <MarkdownEditor {...props} />;
}

/**
 * The sample document with the HTML part in the plain part's place too, so
 * the Unlocked part story shows the same part locked and unlocked.
 */
const HTML_PART = SAMPLE_DOCUMENT_BLOCKS.find((block) => block.id === SAMPLE_HTML_PART);
if (!HTML_PART) throw new Error("The sample document has no HTML part.");
const HTML_PART_TWICE: readonly OpenedBlock[] = SAMPLE_DOCUMENT_BLOCKS.map((block) =>
  block.id === SAMPLE_PLAIN_PART ? { ...HTML_PART, id: block.id, sha256: block.sha256 } : block,
);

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
    await expectOptionalCentred(canvasElement);
    await expectNoteCloseToText(canvasElement);
  },
};

/**
 * "Optional" sits on the same centre line as the buttons after it, in every
 * locked part. The editor's text styles once lifted it by a paragraph's gap.
 */
async function expectOptionalCentred(canvasElement: HTMLElement) {
  const rows = [...canvasElement.querySelectorAll("[data-testid='locked-part-actions']")];

  await expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    const [word, button] = [row.firstElementChild, row.querySelector("button")];
    if (!word || !button) throw new Error("A locked part's actions are missing.");

    const centre = (box: DOMRect) => box.top + box.height / 2;
    const gap = Math.abs(
      centre(word.getBoundingClientRect()) - centre(button.getBoundingClientRect()),
    );
    await expect(gap).toBeLessThan(1.5);
  }
}

/**
 * Turva's note sits as close above the grey box as a field's label sits
 * above its field, 0.25rem, in every locked part. The editor's text styles
 * once widened it by a paragraph's gap, and a margin of the box's own added
 * more.
 */
async function expectNoteCloseToText(canvasElement: HTMLElement) {
  const notes = [...canvasElement.querySelectorAll("[data-testid='locked-part-note']")];

  await expect(notes.length).toBeGreaterThan(0);
  for (const note of notes) {
    const text = note.parentElement?.querySelector("[data-testid='locked-text']");
    const labelGap = parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.25;
    if (!text) throw new Error("A locked part's text is missing.");

    const gap = text.getBoundingClientRect().top - note.getBoundingClientRect().bottom;
    await expect(Math.abs(gap - labelGap)).toBeLessThan(1);
  }
}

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

/**
 * The same part of raw HTML twice: locked first, as it opens, then
 * unlocked, with the original above, read-only, with its tags, and the
 * editor's copy below, with the tags and the image's description removed,
 * as its label says.
 */
export const UnlockedPart: Story = {
  args: { blocks: HTML_PART_TWICE },
  play: async ({ canvasElement }) => {
    const dialog = await askToUnlock(canvasElement, SAMPLE_PLAIN_PART);

    await userEvent.click(within(dialog).getByRole("button", { name: "Unlock and edit" }));

    await expect(partOf(canvasElement, "locked", SAMPLE_HTML_PART)).toHaveTextContent(
      '<div class="sign-off">',
    );

    const part = await waitFor(() => partOf(canvasElement, "unlocked", SAMPLE_PLAIN_PART));
    const original = await within(part).findByRole("group", { name: "Original text" });
    const edited = within(part).getByRole("group", {
      name: "Edited text (text causing formatting issues removed)",
    });

    await expect(original).toHaveTextContent('<div class="sign-off">');
    await expect(edited).toHaveTextContent("Signed for the fictional Riverbank deployment.");
    await expect(edited).not.toHaveTextContent("<div");
    await expect(edited).not.toHaveTextContent("Officer's signature");
    await expect(
      within(part).getByRole("checkbox", { name: "I have checked this part" }),
    ).not.toBeChecked();
    await expectSetApart(part);
  },
};

/**
 * Callouts of each type, each a locked part, since nobody can make one in
 * the editor: shown as it is in the file, under Turva's note, never drawn
 * as the site draws it and never as a box to edit.
 */
export const Callouts: Story = {
  args: { blocks: SAMPLE_CALLOUT_BLOCKS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getAllByTestId("part-source")).toHaveLength(6));
    await expect(canvas.getAllByText("This part is locked")).toHaveLength(6);
    await expect(canvasElement.querySelector("[data-callout]")).toBeNull();
    await expect(canvasElement).toHaveTextContent('??? info "How risk is derived"');
  },
};

/**
 * The same callouts in a safety file made since 21 December 2026. Its site
 * draws no callout, so each is the words typed, on the site, on the page,
 * in the PDF and here, where a person can edit them.
 */
export const CalloutsAsWords: Story = {
  args: { blocks: SAMPLE_PLAIN_CALLOUT_BLOCKS, marks: true, callouts: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() =>
      expect(canvasElement).toHaveTextContent('??? info "How risk is derived"'),
    );
    await expect(canvas.queryByText("This part is locked")).toBeNull();
    await expect(canvas.queryAllByTestId("part-source")).toHaveLength(0);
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

export const CalloutsAsWordsDarkMode: Story = {
  ...CalloutsAsWords,
  globals: { colorScheme: "dark" },
};
