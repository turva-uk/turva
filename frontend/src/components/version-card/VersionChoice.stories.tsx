/**
 * VersionChoice Component Stories
 *
 * The version card a person decides in, here with a form field's words, as
 * a hazard form draws a field both changed. A part of a document shows it
 * too, with its own words: see the clash part and carried change part.
 * Fictional people and text.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { fn } from "storybook/test";

import { TextAreaField } from "@/components/form";
import { QuotedText } from "@/components/text-panel";
import { BodyText } from "@/components/typography";
import VersionChoice, { type VersionChoiceValue } from "./VersionChoice";

const MINE = "Readings are reviewed in a daily batch.";
const THEIRS = "Readings are reviewed in an overnight batch, after the clinic has closed.";

/** A field's value, quoted, as the form shows it. */
function value(text: string) {
  return (
    <QuotedText>
      <BodyText preserveLines>{text}</BodyText>
    </QuotedText>
  );
}

const meta: Meta<typeof VersionChoice> = {
  title: "Cards/Version choice",
  component: VersionChoice,
  parameters: { layout: "padded" },
  args: {
    description:
      "You changed this, and Sam Okafor saved a change to it on 14 Dec 2026, 10:30, after you opened the form.",
    options: [
      { value: "mine", label: "Keep your version", detail: value(MINE) },
      { value: "theirs", label: "Keep Sam Okafor's version", detail: value(THEIRS) },
      { value: "edit", label: "Edit your version" },
    ],
    choice: null,
    onChoose: fn(),
  },
  // The story keeps the choice, as the form does, so choosing selects it,
  // and "Edit your version" shows the field, as the form's does.
  render: function Render(args) {
    const [choice, setChoice] = useState<VersionChoiceValue | null>(args.choice);

    return (
      <VersionChoice
        {...args}
        choice={choice}
        onChoose={(next) => {
          setChoice(next);
          args.onChoose(next);
        }}
      >
        <TextAreaField aria-label="Cause" required autosize minRows={3} defaultValue={MINE} />
      </VersionChoice>
    );
  },
};
export default meta;

type Story = StoryObj<typeof VersionChoice>;

/** Undecided: three choices, each version in a grey box. */
export const Undecided: Story = {};

/** A save tried before choosing says so in red under the choices. */
export const NotYetChosen: Story = {
  args: { error: "Choose which to keep." },
};

/** Editing: the field under the choices, lined up with the boxes, holding your version. */
export const Editing: Story = {
  args: { choice: "edit" },
};

/** Read-only, as when editing rights have gone: each version under a bold label, and no choice. */
export const ReadOnly: Story = {
  args: {
    readOnly: {
      heading: "You both changed this",
      text: "Sam Okafor saved a change to it on 14 Dec 2026, 10:30, after you opened the form. Editing is no longer available, so no choice can be made.",
      versions: [
        { label: "Your version", content: value(MINE) },
        { label: "Sam Okafor's version", content: value(THEIRS) },
      ],
    },
  },
};

export const DarkModeUndecided: Story = { ...Undecided, globals: { colorScheme: "dark" } };
export const DarkModeNotYetChosen: Story = {
  ...NotYetChosen,
  globals: { colorScheme: "dark" },
};
export const DarkModeEditing: Story = { ...Editing, globals: { colorScheme: "dark" } };
export const DarkModeReadOnly: Story = { ...ReadOnly, globals: { colorScheme: "dark" } };
