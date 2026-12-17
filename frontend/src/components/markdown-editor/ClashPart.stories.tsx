/**
 * ClashPart Component Stories
 *
 * A part the person and somebody else both changed, in each state of its
 * decision, drawn as the field clash card is. Fictional text and people
 * throughout.
 */

import { Box } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, within } from "storybook/test";

import { BodyText } from "@/components/typography";
import ClashPart from "./ClashPart";
import type { Decision } from "./conflictEditing";
import { SAMPLE_CLASHES, SAMPLE_OKAFOR } from "./sampleConflict";

const meta: Meta<typeof ClashPart> = {
  title: "Forms/Markdown editor/Clash part",
  component: ClashPart,
  parameters: { layout: "padded" },
  args: {
    decision: "undecided",
    ...SAMPLE_CLASHES.paragraph,
    author: SAMPLE_OKAFOR,
    canEdit: true,
    onUseNewer: fn(),
    onUseMine: fn(),
    onEdit: fn(),
  },
  // The story keeps the decision, as the editor does, so choosing selects it.
  render: function Render(args) {
    const [decision, setDecision] = useState<Decision>(args.decision);

    return (
      <ClashPart
        {...args}
        decision={decision}
        onUseMine={() => {
          setDecision("kept");
          args.onUseMine();
        }}
        onUseNewer={() => {
          setDecision("dropped");
          args.onUseNewer();
        }}
        onEdit={() => {
          setDecision("edited");
          args.onEdit();
        }}
      >
        {args.children ?? <BodyText>The editor holds your version&apos;s text here.</BodyText>}
      </ClashPart>
    );
  },
};
export default meta;

type Story = StoryObj<typeof ClashPart>;

/** Undecided: three choices, each version in a grey box, and no buttons. */
export const Paragraph: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};

/** A table: each version's table whole, in its box. */
export const Table: Story = { args: SAMPLE_CLASHES.table };

/**
 * A locked part: somebody changed the content tabs outside Turva while
 * the person changed the paragraph beside them. Each version is shown
 * whole, as the reader shows it. The person's version holds the tabs as
 * they opened them, which the newer version no longer has, so it cannot
 * be opened to edit, and only the two versions are offered.
 */
export const LockedPart: Story = { args: { ...SAMPLE_CLASHES.locked, canEdit: false } };

/** The person deleted the part, shown struck through; somebody else changed it. */
export const YouDeleted: Story = { args: SAMPLE_CLASHES.youDeleted };

/** Somebody else deleted the part, shown struck through; the person changed it. */
export const TheyDeleted: Story = { args: SAMPLE_CLASHES.theyDeleted };

/** Decided: the newer version is kept. */
export const UsedNewer: Story = { args: { decision: "dropped" } };

/** Decided: the person's version is kept. */
export const UsedMine: Story = { args: { decision: "kept" } };

/** Being edited: the person's version, in the editor, under the choices. */
export const Editing: Story = {
  args: { decision: "edited" },
};

/** The newer save was the person's own, such as from another tab. */
export const OwnSave: Story = { args: { author: { ...SAMPLE_OKAFOR, by_you: true } } };

/** Turva could not say who saved the newer version. */
export const AuthorUnknown: Story = { args: { author: null } };

/** Read-only, after editing rights were taken away: nothing is offered. */
export const ReadOnly: Story = { args: { readOnly: true } };

/** At phone width, 360 pixels: a wide table scrolls in its box, and nothing overflows sideways. */
export const PhoneWidth: Story = {
  args: SAMPLE_CLASHES.table,
  decorators: [
    (Story) => (
      <Box maw={360}>
        <Story />
      </Box>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

export const DarkModeParagraph: Story = { ...Paragraph, globals: { colorScheme: "dark" } };
export const DarkModeTable: Story = { ...Table, globals: { colorScheme: "dark" } };
export const DarkModeLockedPart: Story = { ...LockedPart, globals: { colorScheme: "dark" } };
export const DarkModeYouDeleted: Story = { ...YouDeleted, globals: { colorScheme: "dark" } };
export const DarkModeUsedMine: Story = { ...UsedMine, globals: { colorScheme: "dark" } };
export const DarkModeEditing: Story = { ...Editing, globals: { colorScheme: "dark" } };
export const DarkModeReadOnly: Story = { ...ReadOnly, globals: { colorScheme: "dark" } };
export const DarkModePhoneWidth: Story = { ...PhoneWidth, globals: { colorScheme: "dark" } };
