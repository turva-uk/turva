/**
 * CarriedChangePart Component Stories
 *
 * One of the person's own changes, carried over onto a newer version, in
 * each state of its decision, drawn as the clash card is.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { BodyText } from "@/components/typography";
import CarriedChangePart from "./CarriedChangePart";

const meta: Meta<typeof CarriedChangePart> = {
  title: "Forms/Markdown editor/Carried change part",
  component: CarriedChangePart,
  parameters: { layout: "padded" },
  args: {
    decision: "undecided",
    texts: [
      "This report covers BP@Home, a fictional service for home blood pressure readings.",
    ],
    replaced: ["This report covers BP@Home, a fictional blood pressure service."],
    canEdit: true,
    onKeep: fn(),
    onDrop: fn(),
    onEdit: fn(),
  },
};
export default meta;

type Story = StoryObj<typeof CarriedChangePart>;

/** Still to decide: three choices, each version in a grey box, and no buttons. */
export const Undecided: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByRole("button")).toBeNull();
    await userEvent.click(canvas.getByRole("radio", { name: "Keep your change" }));
    await expect(args.onKeep).toHaveBeenCalledOnce();
  },
};

/** Kept: the person's change is chosen. */
export const Kept: Story = { args: { decision: "kept" } };

/** Undone: the text the person opened is chosen. */
export const Dropped: Story = { args: { decision: "dropped" } };

/** Being edited: the editor's copy of the change, under the choices. */
export const Editing: Story = {
  args: {
    decision: "edited",
    children: <BodyText>The editor holds the change here.</BodyText>,
  },
};

/** A deletion: keep it or undo it, with the text it deletes shown; there is nothing to edit. */
export const Deletion: Story = {
  args: {
    texts: [],
    replaced: ["It follows the clinical risk management plan."],
    canEdit: false,
  },
};

/** A new part of the person's: the newer version has nothing here. */
export const Addition: Story = { args: { replaced: [] } };

/** Read-only, after editing rights were taken away: nothing is offered. */
export const ReadOnly: Story = { args: { readOnly: true } };

export const DarkModeUndecided: Story = { ...Undecided, globals: { colorScheme: "dark" } };
export const DarkModeKept: Story = { ...Kept, globals: { colorScheme: "dark" } };
export const DarkModeDropped: Story = { ...Dropped, globals: { colorScheme: "dark" } };
export const DarkModeEditing: Story = { ...Editing, globals: { colorScheme: "dark" } };
export const DarkModeDeletion: Story = { ...Deletion, globals: { colorScheme: "dark" } };
export const DarkModeReadOnly: Story = { ...ReadOnly, globals: { colorScheme: "dark" } };
