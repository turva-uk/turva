/**
 * FieldClash Storybook Stories
 *
 * A field of a hazard or mitigation form that the person and somebody
 * else both changed, after the form reopened on the newer version.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import type { SavedChange } from "@/api/types";
import { TextAreaField } from "@/components/form";

import FieldClash, { type ClashChoice } from "./FieldClash";

const commit: SavedChange = {
  short_sha: "0123abcd",
  subject: "feat(HAZ-001): update hazard - Fictional delayed review",
  author_name: "Sam Okafor",
  author_email: "s.okafor@riverbank.example.nhs.uk",
  committed_at: "2026-12-14T10:30:00Z",
  by_you: false,
};

const meta: Meta<typeof FieldClash> = {
  title: "Safety/Field clash",
  component: FieldClash,
  parameters: { layout: "padded" },
  args: {
    label: "Cause",
    mine: "Readings are reviewed in a daily batch.",
    theirs: "Readings are reviewed in an overnight batch, after the clinic has closed.",
    by: commit,
    choice: null,
    onChoose: fn(),
  },
  render: function Render(args) {
    const [choice, setChoice] = useState<ClashChoice | null>(args.choice);
    // The field to edit starts with the person's own version, as the form's does.
    const [text, setText] = useState(args.mine);

    return (
      <FieldClash
        {...args}
        choice={choice}
        onChoose={(next) => {
          setChoice(next);
          args.onChoose(next);
        }}
        editor={
          <TextAreaField
            label={args.label}
            required
            autosize
            minRows={3}
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
          />
        }
      />
    );
  },
};

export default meta;
type Story = StoryObj<typeof FieldClash>;

/** Both values, before a choice: the form will not save yet. */
export const Undecided: Story = {};

/** The person kept their own value. */
export const Chosen: Story = {
  args: { choice: "mine" },
};

/**
 * Neither version is right as it stands: choosing to edit shows the field
 * in the card, holding the person's own version to change.
 */
export const EditYourVersion: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByRole("textbox", { name: "Cause" })).toBeNull();

    await userEvent.click(canvas.getByRole("radio", { name: "Edit your version" }));
    await expect(args.onChoose).toHaveBeenCalledWith("edit");

    const field = canvas.getByRole("textbox", { name: "Cause" });
    await expect(field).toHaveValue("Readings are reviewed in a daily batch.");

    // Lined up with the value boxes, and named by its label, which shows
    // only above the card.
    const [box] = canvas.getAllByTestId("clash-value");
    if (!box) throw new Error("No value box.");
    await expect(
      Math.abs(field.getBoundingClientRect().left - box.getBoundingClientRect().left),
    ).toBeLessThan(1);
    await expect(
      Math.abs(field.getBoundingClientRect().right - box.getBoundingClientRect().right),
    ).toBeLessThan(1);
    await expect(
      canvas.getAllByText("Cause").filter((label) => label.offsetWidth > 1),
    ).toHaveLength(1);

    await userEvent.type(field, " Reviewed again each morning.");
    await expect(field).toHaveValue(
      "Readings are reviewed in a daily batch. Reviewed again each morning.",
    );
  },
};

/** The field to edit, already chosen. */
export const Editing: Story = {
  args: { choice: "edit" },
};

/** A save tried before choosing says so under the choice. */
export const NotYetChosen: Story = {
  args: { error: "Choose which cause to keep." },
};

/** Scores clash as any field does. The risk level is the form's preview, never shown here. */
export const Scores: Story = {
  args: {
    label: "Your initial assessment",
    mine: "Severity 4 - Major, likelihood 3 - Medium",
    theirs: "Severity 4 - Major, likelihood 1 - Very low",
  },
};

/** Turva could not say who saved the newer value, or one value is empty. */
export const UnknownSaveAndBlank: Story = {
  args: {
    by: null,
    label: "Risk justification or closure reason",
    mine: "",
    theirs: "Daily review",
  },
};

/** Editing rights have gone: the values stay, and no choice can be made. */
export const ReadOnly: Story = {
  args: { readOnly: true, choice: "theirs" },
};

/**
 * The newer save was the person's own, made in another tab: it says
 * "you", and never names them as somebody else.
 */
export const SavedByYou: Story = {
  args: {
    label: "Hazard title",
    mine: "hazard-test-1-5",
    theirs: "hazard-test-1-4",
    by: { ...commit, author_name: "Dr Anita Patel", by_you: true },
  },
};

/**
 * Each value was typed on more than one line. Each box keeps the lines,
 * so the choice shows the text as it would be saved, never run together.
 */
export const OnSeveralLines: Story = {
  args: {
    mine: "Two patients share a name and date of birth\n\nAnita was here",
    theirs: "Two patients share a name and date of birth\n\nOlly was here",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const box of canvas.getAllByTestId("clash-value")) {
      const text = box.querySelector("p");
      if (!text) throw new Error("A value box holds no text.");

      const lineHeight = parseFloat(getComputedStyle(text).lineHeight);

      // Three lines: the first, the blank one and the last.
      await expect(text.getBoundingClientRect().height).toBeGreaterThanOrEqual(
        lineHeight * 3 - 1,
      );
    }
  },
};

export const DarkMode: Story = {
  ...NotYetChosen,
  globals: { colorScheme: "dark" },
};

export const EditingDarkMode: Story = {
  ...Editing,
  globals: { colorScheme: "dark" },
};

export const OnSeveralLinesDarkMode: Story = {
  ...OnSeveralLines,
  globals: { colorScheme: "dark" },
};

export const SavedByYouDarkMode: Story = {
  ...SavedByYou,
  globals: { colorScheme: "dark" },
};
