/**
 * CarriedChangePart Component Stories
 *
 * One of the person's own changes, carried over onto a newer version, in
 * each state of its decision.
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
    onChangeDecision: fn(),
  },
};
export default meta;

type Story = StoryObj<typeof CarriedChangePart>;

/** Still to decide: Keep, Drop or Edit. */
export const Undecided: Story = {
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Keep" }));
    await expect(args.onKeep).toHaveBeenCalledOnce();
  },
};

export const Kept: Story = { args: { decision: "kept" } };

/** Dropped: the newer version's text is shown, and kept. */
export const Dropped: Story = { args: { decision: "dropped" } };

/** Being edited: the text it replaces above, read-only, and the editor's copy below. */
export const Editing: Story = {
  args: {
    decision: "edited",
    children: <BodyText>The editor holds the change here.</BodyText>,
  },
};

/** A deletion: what was deleted is shown, and there is nothing to edit. */
export const Deletion: Story = {
  args: {
    texts: [],
    replaced: ["It follows the clinical risk management plan."],
    canEdit: false,
  },
};

/** Read-only, after editing rights were taken away: nothing is offered. */
export const ReadOnly: Story = { args: { readOnly: true } };

export const DarkModeUndecided: Story = { ...Undecided, globals: { colorScheme: "dark" } };
export const DarkModeKept: Story = { ...Kept, globals: { colorScheme: "dark" } };
export const DarkModeDropped: Story = { ...Dropped, globals: { colorScheme: "dark" } };
export const DarkModeEditing: Story = { ...Editing, globals: { colorScheme: "dark" } };
export const DarkModeDeletion: Story = { ...Deletion, globals: { colorScheme: "dark" } };
