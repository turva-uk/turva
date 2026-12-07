/**
 * SafetyDocumentEditor Storybook Stories
 *
 * Each failure story types into the document, presses Save, and shows the
 * draft kept. All the text is fictional.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ApiError } from "@/api/client";
import {
  SAMPLE_CLASH_CONFLICT,
  SAMPLE_CONFLICT_BLOCKS,
} from "@/components/markdown-editor/sampleConflict";
import { SAMPLE_DOCUMENT_BLOCKS } from "@/components/markdown-editor/sampleDocument";

import SafetyDocumentEditor from "./SafetyDocumentEditor";

const TITLE = "Clinical safety case report";
const TYPED = " Reviewed again in April.";

const meta: Meta<typeof SafetyDocumentEditor> = {
  title: "Safety/Safety document editor",
  component: SafetyDocumentEditor,
  parameters: { layout: "padded" },
  args: {
    title: TITLE,
    blocks: SAMPLE_DOCUMENT_BLOCKS,
    headSha: "a".repeat(40),
    latestHref: "/safety-files/riverbank/documents/safety-case-report",
    onSave: fn(() => Promise.resolve()),
    onCancel: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof SafetyDocumentEditor>;

/** Put the cursor at the end of the editable paragraph, and type after it. */
async function typeIntoTheDocument(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  const editor = await canvas.findByRole("textbox", { name: TITLE });
  const paragraph = [...editor.querySelectorAll("p")].find((each) =>
    each.textContent?.includes("acceptable"),
  );

  if (!paragraph) throw new Error("The editable paragraph is not drawn");

  editor.focus();

  const range = document.createRange();

  range.selectNodeContents(paragraph);
  range.collapse(false);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
  // The editor reads a moved cursor a moment later.
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
  await userEvent.keyboard(TYPED);
  await waitFor(() => expect(paragraph).toHaveTextContent(TYPED.trim()));

  return editor;
}

/** Type, then press Save. */
async function typeAndSave(canvasElement: HTMLElement): Promise<HTMLElement> {
  const editor = await typeIntoTheDocument(canvasElement);

  await userEvent.click(within(canvasElement).getByRole("button", { name: "Save" }));

  return editor;
}

/**
 * A save the API refuses with this status. The refusal is the spy's own
 * implementation, which survives Storybook resetting spies between stories.
 */
function refused(status: number, message: string) {
  return fn(() => Promise.reject(new ApiError(status, message)));
}

/** The document as opened: Save held until something changes. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole("textbox", { name: TITLE });
    await expect(canvas.getByRole("button", { name: "Save" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

/** Typed into: Save is offered. */
export const Editing: Story = {
  play: async ({ canvasElement }) => {
    await typeIntoTheDocument(canvasElement);
    await expect(
      within(canvasElement).getByRole("button", { name: "Save" }),
    ).not.toHaveAttribute("aria-disabled");
  },
};

/** Saved: the success message, and the editor done with. */
export const Saved: Story = {
  play: async ({ canvasElement, args }) => {
    await typeAndSave(canvasElement);
    await expect(await within(canvasElement).findByRole("status")).toHaveTextContent("Saved");
    await expect(args.onSave).toHaveBeenCalledOnce();
  },
};

/** Somebody else saved first: nothing saved, the draft kept and frozen. */
export const Conflict: Story = {
  args: { onSave: refused(409, "This safety file changed after you opened it.") },
  play: async ({ canvasElement }) => {
    const editor = await typeAndSave(canvasElement);
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("alert")).toHaveTextContent("this document changed");
    await expect(editor).toHaveTextContent(TYPED.trim());
    await expect(editor).toHaveAttribute("contenteditable", "false");
    await expect(canvas.queryByRole("button", { name: "Copy my draft" })).toBeNull();
  },
};

/** Editing rights went while the draft was open: read-only, with the draft kept. */
/**
 * Reopened on the newer version after a conflict, as the document page
 * does: the person's changes carried over, a clash, and other people's
 * changes labelled. Nothing saves until each marked part is decided.
 */
export const ReopenedAfterConflict: Story = {
  args: { blocks: SAMPLE_CONFLICT_BLOCKS, conflict: SAMPLE_CLASH_CONFLICT },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(
        "Someone saved a newer version while you were editing",
      ),
    ).toBeVisible();
  },
};

/** The page could not reopen it: the read-only screen says why. */
export const ConflictNotReopened: Story = {
  args: {
    onSave: refused(409, "This safety file changed after you opened it."),
    onConflict: fn(() =>
      Promise.reject(new Error("Turva cannot open the newer version for editing.")),
    ),
  },
  play: Conflict.play,
};

export const RightsRevoked: Story = {
  args: { onSave: refused(403, "You no longer have editing rights for this safety file.") },
  play: async ({ canvasElement }) => {
    const editor = await typeAndSave(canvasElement);

    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(
      "You can no longer edit this document",
    );
    await expect(editor).toHaveTextContent(TYPED.trim());
    await expect(editor).toHaveAttribute("contenteditable", "false");
  },
};

/** Turva could not prove the save right: the integrity alert, and the draft kept. */
export const Refused: Story = {
  args: {
    onSave: refused(
      422,
      "Nothing was saved. A part would read differently on the published site.",
    ),
  },
  play: async ({ canvasElement }) => {
    const editor = await typeAndSave(canvasElement);

    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(
      "would read differently on the published site",
    );
    await expect(editor).toHaveTextContent(TYPED.trim());
  },
};

/** The server did not answer clearly: the save may have happened. */
export const MayNotHaveSaved: Story = {
  args: { onSave: refused(503, "Turva could not complete the save.") },
  play: async ({ canvasElement }) => {
    const editor = await typeAndSave(canvasElement);

    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(
      "The save may not have happened",
    );
    await expect(editor).toHaveTextContent(TYPED.trim());
  },
};

/** The server refused the request, and said why. */
export const RequestRefused: Story = {
  args: { onSave: refused(400, "Each entry needs its text or the id it keeps.") },
  play: async ({ canvasElement }) => {
    const editor = await typeAndSave(canvasElement);

    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(
      "Each entry needs its text or the id it keeps.",
    );
    await expect(editor).toHaveTextContent(TYPED.trim());
  },
};

/** For somebody who may read the file but not write it. */
export const ReadOnly: Story = {
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("textbox", { name: TITLE })).toHaveAttribute(
      "contenteditable",
      "false",
    );
    await expect(canvas.queryByRole("button", { name: "Save" })).toBeNull();
  },
};

/** Saving: Save shows it is under way, and Cancel waits. */
export const Saving: Story = {
  args: { onSave: fn(() => new Promise<void>(() => undefined)) },
  play: async ({ canvasElement }) => {
    await typeAndSave(canvasElement);
    await expect(within(canvasElement).getByRole("button", { name: "Cancel" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

export const DefaultDarkMode: Story = { ...Default, globals: { colorScheme: "dark" } };

export const EditingDarkMode: Story = { ...Editing, globals: { colorScheme: "dark" } };

export const SavedDarkMode: Story = { ...Saved, globals: { colorScheme: "dark" } };

export const ConflictDarkMode: Story = { ...Conflict, globals: { colorScheme: "dark" } };

export const RightsRevokedDarkMode: Story = {
  ...RightsRevoked,
  globals: { colorScheme: "dark" },
};

export const RefusedDarkMode: Story = { ...Refused, globals: { colorScheme: "dark" } };

export const MayNotHaveSavedDarkMode: Story = {
  ...MayNotHaveSaved,
  globals: { colorScheme: "dark" },
};

export const RequestRefusedDarkMode: Story = {
  ...RequestRefused,
  globals: { colorScheme: "dark" },
};

export const ReadOnlyDarkMode: Story = { ...ReadOnly, globals: { colorScheme: "dark" } };

export const SavingDarkMode: Story = { ...Saving, globals: { colorScheme: "dark" } };

export const ReopenedAfterConflictDarkMode: Story = {
  ...ReopenedAfterConflict,
  globals: { colorScheme: "dark" },
};
