/**
 * CarriedChangePart Component Stories
 *
 * One of the person's own changes, carried over onto a newer version, in
 * each state of its decision, drawn as the clash card is.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, within } from "storybook/test";

import { BodyText } from "@/components/typography";
import CarriedChangePart from "./CarriedChangePart";
import type { Decision } from "./conflictEditing";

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
  // The story keeps the decision, as the editor does, so choosing selects it.
  render: function Render(args) {
    const [decision, setDecision] = useState<Decision>(args.decision);

    return (
      <CarriedChangePart
        {...args}
        decision={decision}
        onKeep={() => {
          setDecision("kept");
          args.onKeep();
        }}
        onDrop={() => {
          setDecision("dropped");
          args.onDrop();
        }}
        onEdit={() => {
          setDecision("edited");
          args.onEdit();
        }}
      >
        {args.children ?? <BodyText>The editor holds the change here.</BodyText>}
      </CarriedChangePart>
    );
  },
};
export default meta;

type Story = StoryObj<typeof CarriedChangePart>;

/** Still to decide: three choices, each version in a grey box, and no buttons. */
export const Undecided: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};

/** Kept: the person's change is chosen. */
export const Kept: Story = { args: { decision: "kept" } };

/** Undone: the text the person opened is chosen. */
export const Dropped: Story = { args: { decision: "dropped" } };

/** Being edited: the editor's copy of the change, under the choices. */
export const Editing: Story = {
  args: { decision: "edited" },
};

/** A deletion: keep it, its text struck through, or undo it; there is nothing to edit. */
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
