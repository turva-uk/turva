/**
 * ClashPart Component Stories
 *
 * A part the person and somebody else both changed, in each state of its
 * decision. Fictional text and people throughout.
 */

import { Box } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { BodyText } from "@/components/typography";
import ClashPart from "./ClashPart";
import { SAMPLE_CLASHES, SAMPLE_OKAFOR } from "./sampleConflict";

const meta: Meta<typeof ClashPart> = {
  title: "Forms/Markdown editor/Clash part",
  component: ClashPart,
  parameters: { layout: "padded" },
  args: {
    decision: "undecided",
    ...SAMPLE_CLASHES.paragraph,
    author: SAMPLE_OKAFOR,
    onUseNewer: fn(),
    onUseMine: fn(),
    onEdit: fn(),
    onChangeDecision: fn(),
  },
};
export default meta;

type Story = StoryObj<typeof ClashPart>;

/** Opens on "Changes": struck through only in the newer version, underlined only in yours. */
export const Paragraph: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("radio", { name: "Changes" })).toBeChecked();
    await userEvent.click(canvas.getByRole("button", { name: "Use mine" }));
    await expect(args.onUseMine).toHaveBeenCalledOnce();
  },
};

/** Rewritten almost entirely: still opens on "Changes". */
export const Rewritten: Story = { args: SAMPLE_CLASHES.rewritten };

/** A table: the marks sit inside the changed cells. */
export const Table: Story = { args: SAMPLE_CLASHES.table };

/** A locked part: each version shown whole, as the reader shows it. */
export const LockedPart: Story = { args: SAMPLE_CLASHES.locked };

/** The person deleted the part; somebody else changed it. */
export const YouDeleted: Story = { args: SAMPLE_CLASHES.youDeleted };

/** Somebody else deleted the part; the person changed it. */
export const TheyDeleted: Story = { args: SAMPLE_CLASHES.theyDeleted };

/** Showing the newer version whole. */
export const NewerVersion: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("radio", { name: "Newer version" }));
  },
};

/** Decided: the newer version is used. */
export const UsedNewer: Story = { args: { decision: "dropped" } };

/** Decided: the person's version is used. */
export const UsedMine: Story = { args: { decision: "kept" } };

/** A locked part, decided each way. */
export const LockedPartUsedNewer: Story = {
  args: { ...SAMPLE_CLASHES.locked, decision: "dropped" },
};
export const LockedPartUsedMine: Story = {
  args: { ...SAMPLE_CLASHES.locked, decision: "kept" },
};

/** A deletion, decided each way: the part goes, or stays. */
export const YouDeletedUsedMine: Story = {
  args: { ...SAMPLE_CLASHES.youDeleted, decision: "kept" },
};
export const TheyDeletedUsedNewer: Story = {
  args: { ...SAMPLE_CLASHES.theyDeleted, decision: "dropped" },
};

/** Being edited: the person's version above, read-only, and the newer version's text below to edit. */
export const Editing: Story = {
  args: {
    decision: "edited",
    children: <BodyText>The editor holds the newer version&apos;s text here.</BodyText>,
  },
};

/** Turva could not say who saved the newer version. */
export const AuthorUnknown: Story = { args: { author: null } };

/** Read-only, after editing rights were taken away: nothing is offered. */
export const ReadOnly: Story = { args: { readOnly: true } };

/**
 * At phone width, 360 pixels: nothing overflows sideways. A wide table
 * scrolls in its own region, and the words a screen reader hears before
 * each change scroll with it, so they never widen the page.
 */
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
    const region = canvasElement.querySelector("table")?.parentElement;
    const spoken = [...(region?.querySelectorAll("del > span, ins > span") ?? [])];

    await expect(region).toBeTruthy();
    await expect(spoken.length).toBeGreaterThan(0);
    for (const words of spoken) {
      await expect(region?.contains((words as HTMLElement).offsetParent)).toBe(true);
    }
  },
};

export const DarkModeParagraph: Story = { ...Paragraph, globals: { colorScheme: "dark" } };
export const DarkModeRewritten: Story = { ...Rewritten, globals: { colorScheme: "dark" } };
export const DarkModeTable: Story = { ...Table, globals: { colorScheme: "dark" } };
export const DarkModeLockedPart: Story = { ...LockedPart, globals: { colorScheme: "dark" } };
export const DarkModeYouDeleted: Story = { ...YouDeleted, globals: { colorScheme: "dark" } };
export const DarkModeTheyDeleted: Story = { ...TheyDeleted, globals: { colorScheme: "dark" } };
export const DarkModeUsedNewer: Story = { ...UsedNewer, globals: { colorScheme: "dark" } };
export const DarkModeUsedMine: Story = { ...UsedMine, globals: { colorScheme: "dark" } };
export const DarkModeEditing: Story = { ...Editing, globals: { colorScheme: "dark" } };
export const DarkModePhoneWidth: Story = { ...PhoneWidth, globals: { colorScheme: "dark" } };
