/**
 * PartChoice Component Stories
 *
 * The card every decision in a document is drawn on: `ClashPart` and
 * `CarriedChangePart` show it with their own words. Fictional text.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import { BodyText } from "@/components/typography";
import PartChoice, { PartVersion } from "./PartChoice";

const meta: Meta<typeof PartChoice> = {
  title: "Forms/Markdown editor/Part choice",
  component: PartChoice,
  parameters: { layout: "padded" },
  args: {
    description: "You changed this part, and Joseph Okafor saved a change to it.",
    options: [
      {
        value: "mine",
        label: "Keep your version",
        detail: <PartVersion texts={["Three hazards remain open."]} />,
      },
      {
        value: "theirs",
        label: "Keep Joseph Okafor's version",
        detail: <PartVersion texts={["Two hazards remain open."]} />,
      },
      { value: "edit", label: "Edit your version" },
    ],
    choice: null,
    onChoose: fn(),
  },
};
export default meta;

type Story = StoryObj<typeof PartChoice>;

/** Undecided: three choices, each version in a grey box. */
export const Undecided: Story = {};

/** Editing: the editor's copy under the choices, with no label of its own. */
export const Editing: Story = {
  args: {
    choice: "edit",
    children: <BodyText>The editor holds your version here.</BodyText>,
  },
};

/** Read-only: each version, and no choice. */
export const ReadOnly: Story = {
  args: {
    readOnly: {
      heading: "You both changed this part",
      text: "Editing is no longer available, so no choice can be made.",
      versions: [
        {
          label: "Your version",
          content: <PartVersion texts={["Three hazards remain open."]} />,
        },
        { label: "Joseph Okafor's version", content: <PartVersion texts={[]} /> },
      ],
    },
  },
};

export const DarkModeUndecided: Story = { ...Undecided, globals: { colorScheme: "dark" } };
export const DarkModeEditing: Story = { ...Editing, globals: { colorScheme: "dark" } };
export const DarkModeReadOnly: Story = { ...ReadOnly, globals: { colorScheme: "dark" } };
