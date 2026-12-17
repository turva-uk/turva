/**
 * PartVersion Component Stories
 *
 * One version of a part of a document, in the grey box a version choice
 * shows under each option. Fictional text.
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

export const DarkModeOnePart: Story = { ...OnePart, globals: { colorScheme: "dark" } };
export const DarkModeDeleted: Story = { ...Deleted, globals: { colorScheme: "dark" } };
