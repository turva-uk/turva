/**
 * NarrativeField Storybook Stories
 *
 * A hazard's or mitigation's narrative, edited part by part as a document
 * is, or shown read-only with the reason when Turva cannot open it.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";

import { SAMPLE_NARRATIVE } from "@/test/safetyFile";

import NarrativeField from "./NarrativeField";

const meta: Meta<typeof NarrativeField> = {
  title: "Safety/Narrative field",
  component: NarrativeField,
  parameters: { layout: "padded" },
  args: {
    parts: SAMPLE_NARRATIVE,
    stored: "",
    onDraftChange: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof NarrativeField>;

/** The parts Turva sent: two are locked on their own, the rest editable. */
export const Editable: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("textbox", { name: "Additional narrative" }),
    ).toHaveAttribute("contenteditable", "true");
    await expect(canvas.getAllByText("This part is locked")).toHaveLength(2);
    await waitFor(() => expect(args.onDraftChange).toHaveBeenCalled());
  },
};

/** A new record has no narrative yet, so nothing is locked. */
export const NewRecord: Story = {
  args: { parts: { blocks: [], unavailable: null } },
};

/** Turva cannot open it for editing: locked whole, shown as its raw text, with the reason. */
export const CannotBeEdited: Story = {
  args: {
    parts: {
      blocks: null,
      unavailable:
        "This narrative is too large to edit here, so the rest of the form saves without changing it.",
    },
    stored: "## Notes\n\nA **fictional** narrative, kept exactly as stored.",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("textbox", { name: "Additional narrative" })).toBeNull();
    // Locked whole, so shown only as its raw text, never drawn.
    await expect(canvas.getByTestId("part-source")).toHaveTextContent("## Notes");
    await expect(canvas.queryByRole("heading", { name: "Notes" })).toBeNull();
  },
};

/** Turva cannot open it, and nothing is stored. */
export const CannotBeEditedEmpty: Story = {
  args: {
    parts: { blocks: null, unavailable: "Turva cannot read this safety file's settings." },
  },
};

/** The server's message about the narrative, under it. */
export const ServerError: Story = {
  args: { error: "Shorten the narrative." },
};

/** Editing rights have gone: the parts stay, and nothing can be unlocked. */
export const ReadOnly: Story = {
  args: { readOnly: true },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
