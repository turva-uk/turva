/**
 * TheirChangePart Component Stories
 *
 * Somebody else's change, labelled with who last changed it and when, or
 * plainly that Turva cannot say.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { BodyText } from "@/components/typography";
import { SAMPLE_OKAFOR } from "./sampleConflict";
import TheirChangePart from "./TheirChangePart";

const meta: Meta<typeof TheirChangePart> = {
  title: "Forms/Markdown editor/Their change part",
  component: TheirChangePart,
  parameters: { layout: "padded" },
  args: {
    author: SAMPLE_OKAFOR,
    children: <BodyText>Two hazards remain open, and one is closed.</BodyText>,
  },
};
export default meta;

type Story = StoryObj<typeof TheirChangePart>;

export const ChangedBy: Story = {};

/** Turva could not say who: it says so, and never guesses. */
export const AuthorUnknown: Story = { args: { author: null } };

/** Somebody deleted a part here. */
export const Deleted: Story = { args: { deletion: true, children: undefined } };

export const DarkModeChangedBy: Story = { ...ChangedBy, globals: { colorScheme: "dark" } };
export const DarkModeDeleted: Story = { ...Deleted, globals: { colorScheme: "dark" } };
