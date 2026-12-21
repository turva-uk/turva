/**
 * PartVersion Component Stories
 *
 * One version of a part of a document, in the grey box a version choice
 * shows under each option, each part drawn as the editor draws it.
 * Fictional text.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import PartVersion from "./PartVersion";

const meta: Meta<typeof PartVersion> = {
  title: "Forms/Markdown editor/Part version",
  component: PartVersion,
  parameters: { layout: "padded" },
  args: { texts: ["Three hazards remain open, and **each** has a named owner."] },
};
export default meta;

type Story = StoryObj<typeof PartVersion>;

/** A version of one part, drawn as a reader shows it. */
export const OnePart: Story = {};

/** A version of several parts, in one box. */
export const SeveralParts: Story = {
  args: {
    texts: [
      "Two hazards remain open.",
      "- **HAZ-003**, inaccurate readings\n- **HAZ-004**, access",
    ],
  },
};

/** A deletion: the text deleted, struck through in the words' own colour. */
export const Deleted: Story = {
  args: {
    deleted: true,
    texts: ["See the hazard log, and the clinical risk management plan."],
  },
};

/**
 * A table, drawn as the editor draws it in the document, beside a callout,
 * which nobody can make in the editor, so it is a locked part showing its
 * source.
 */
export const CalloutAndTable: Story = {
  args: {
    texts: [
      '!!! note "Check the dose"\n    Before every fictional clinic.',
      "| Role | Name |\n| --- | --- |\n| Clinical Safety Officer | Dr A. Example |",
    ],
  },
};

/** A part the editor would lock, shown as the document's locked part shows it. */
export const LockedPart: Story = {
  args: {
    texts: ['<div class="sign-off">Signed for the fictional Riverbank deployment.</div>'],
  },
};

/** A deleted locked part: its text struck through, Turva's note over it left as it is. */
export const DeletedLockedPart: Story = {
  args: {
    deleted: true,
    texts: ['<div class="sign-off">Signed for the fictional Riverbank deployment.</div>'],
  },
};

export const DarkModeOnePart: Story = { ...OnePart, globals: { colorScheme: "dark" } };
export const DarkModeDeleted: Story = { ...Deleted, globals: { colorScheme: "dark" } };
export const DarkModeCalloutAndTable: Story = {
  ...CalloutAndTable,
  globals: { colorScheme: "dark" },
};
export const DarkModeLockedPart: Story = { ...LockedPart, globals: { colorScheme: "dark" } };
export const DarkModeDeletedLockedPart: Story = {
  ...DeletedLockedPart,
  globals: { colorScheme: "dark" },
};
