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
import {
  SAMPLE_DOCUMENT_BLOCKS,
  SAMPLE_PLAIN_PART,
} from "@/components/markdown-editor/sampleDocument";

import { FormStatus } from "@/components/form/Form";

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
    onSaved: fn(),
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

/** The document as opened: Save can be pressed already. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole("textbox", { name: TITLE });
    await expect(canvas.getByRole("button", { name: "Save" })).not.toHaveAttribute(
      "aria-disabled",
    );
  },
};

/** Save pressed before anything is typed: nothing is sent, and the top says why. */
export const NothingToSave: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await canvas.findByRole("textbox", { name: TITLE });
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));

    const nothing = (await canvas.findByText("Nothing to save")).closest<HTMLElement>(
      '[role="alert"]',
    );
    await expect(nothing).toHaveTextContent("You have not changed the document.");
    await expect(nothing).toHaveFocus();
    await expect(args.onSave).not.toHaveBeenCalled();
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
        "A newer version was saved while you were editing",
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

/**
 * Somebody saved a newer version while this one is open, as the document
 * page finds out: its notice under the title, and a line beside Save. The
 * draft is left as it is.
 */
export const NewerVersionSaved: Story = {
  args: {
    newerVersionSaved: true,
    notice: (
      <FormStatus
        variant="partial_success"
        title="Somebody saved a newer version while you are editing"
        description="Joseph Okafor saved the Clinical safety case report on 7 Dec 2026, 14:20. Your changes are still here, and none of theirs have been put into them. When you save, Turva shows you each difference to decide."
        action={{ label: "Open the latest version", href: "#latest" }}
        stayPut
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const statuses = await canvas.findAllByRole("status");

    // Two status messages: the page's notice, and the line beside Save.
    await expect(statuses).toHaveLength(2);
    await expect(statuses[0]).toHaveTextContent("none of theirs");
    await expect(statuses[1]).toHaveTextContent(
      "A newer version has been saved. When you save, Turva shows you each difference to decide.",
    );
    await expect(statuses[1]).toBeVisible();
  },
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
    onSave: refused(422, "Nothing was saved. A part would read differently in the PDF."),
  },
  play: async ({ canvasElement }) => {
    const editor = await typeAndSave(canvasElement);

    await expect(await within(canvasElement).findByRole("alert")).toHaveTextContent(
      "would read differently in the PDF",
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

/**
 * A new line typed with spaces before it, which the PDF would not show: nothing is sent, and the message says what to use instead.
 */
export const IndentedLine: Story = {
  play: async ({ canvasElement, args }) => {
    const editor = await typeIntoTheDocument(canvasElement);

    await userEvent.keyboard("{Enter}  Indented by hand.");
    await waitFor(() => expect(editor).toHaveTextContent("Indented by hand."));
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Save" }));

    const alert = await within(canvasElement).findByRole("alert");

    await expect(alert).toHaveTextContent(
      "The line \u201cIndented by hand.\u201d starts with spaces or a tab. Safety files do not allow this.",
    );
    await expect(alert).toHaveTextContent("use a list, a quote or a table");
    // The message says what to do, so the general advice is left out.
    await expect(alert).not.toHaveTextContent("Change the parts named");
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

/**
 * A part unlocked and not yet ticked as checked: Save sends nothing, the box
 * says why, and the count shows first, where the page's title sits above it.
 */
export const PartNeedsAttention: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const part = await waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>(
        `[data-locked-part="${String(SAMPLE_PLAIN_PART)}"]`,
      );
      if (!found) throw new Error("The locked part is not drawn");

      return found;
    });

    await userEvent.click(within(part).getByRole("button", { name: "Unlock to edit" }));
    await userEvent.click(await body.findByRole("button", { name: "Unlock and edit" }));
    await canvas.findByRole("checkbox", { name: "I have checked this part" });
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));

    const problems = (
      await canvas.findByText("Please check the highlighted parts")
    ).closest<HTMLElement>('[role="alert"]');
    await expect(problems).toHaveTextContent("1 part needs attention.");
    await expect(problems).toHaveFocus();
    await expect(args.onSave).not.toHaveBeenCalled();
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

/**
 * More typed while the save was sent: the save went through, the newer text
 * stays on screen, read-only, and Save is not offered again from it.
 */
export const SavedButNewestEditsAreNot: Story = {
  args: {
    onSave: fn(() => new Promise<void>((resolve) => setTimeout(resolve, 1500))),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const editor = await typeAndSave(canvasElement);

    // Back into the document, where the cursor was, while Save is sent.
    editor.focus();
    await userEvent.keyboard(" Typed while it saved.");
    await expect(
      await canvas.findByText("Saved, but your newest edits are not", {}, { timeout: 4000 }),
    ).toBeVisible();
    await expect(editor).toHaveTextContent("Typed while it saved.");
    await expect(canvas.getByRole("button", { name: "Save" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(args.onSaved).not.toHaveBeenCalled();
  },
};

export const DefaultDarkMode: Story = { ...Default, globals: { colorScheme: "dark" } };

export const EditingDarkMode: Story = { ...Editing, globals: { colorScheme: "dark" } };

export const SavedDarkMode: Story = { ...Saved, globals: { colorScheme: "dark" } };

export const SavedButNewestEditsAreNotDarkMode: Story = {
  ...SavedButNewestEditsAreNot,
  globals: { colorScheme: "dark" },
};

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

export const NothingToSaveDarkMode: Story = {
  ...NothingToSave,
  globals: { colorScheme: "dark" },
};

export const PartNeedsAttentionDarkMode: Story = {
  ...PartNeedsAttention,
  globals: { colorScheme: "dark" },
};

export const IndentedLineDarkMode: Story = {
  ...IndentedLine,
  globals: { colorScheme: "dark" },
};

export const NewerVersionSavedDarkMode: Story = {
  ...NewerVersionSaved,
  globals: { colorScheme: "dark" },
};

export const ReadOnlyDarkMode: Story = { ...ReadOnly, globals: { colorScheme: "dark" } };

export const SavingDarkMode: Story = { ...Saving, globals: { colorScheme: "dark" } };

export const ReopenedAfterConflictDarkMode: Story = {
  ...ReopenedAfterConflict,
  globals: { colorScheme: "dark" },
};
