/**
 * VersionCard Component Stories
 *
 * The one card every change since a record was opened is shown on, after
 * somebody saved a newer version, as the document editor draws somebody
 * else's change. A card the person decides in is a version choice.
 * Fictional people and text.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";

import { QuotedText } from "@/components/text-panel";
import { MarkdownView } from "@/components/typography";
import VersionCard from "./VersionCard";

const meta: Meta<typeof VersionCard> = {
  title: "Cards/Version card",
  component: VersionCard,
  parameters: { layout: "padded" },
  args: {
    title: "Changed by Joseph Okafor, 7 Dec 2026, 14:20",
    alignWithChoices: true,
    children: (
      <QuotedText>
        <MarkdownView source="Reviewed at the fictional safety board in March and June." />
      </QuotedText>
    ),
  },
};
export default meta;

type Story = StoryObj<typeof VersionCard>;

/** Somebody else's change: who and when, then their text, lined up with a choice's boxes. */
export const Changed: Story = {};

/** At phone width the title wraps, and the box stays inside the card. */
export const PhoneWidth: Story = {
  render: (args) => (
    <Box maw="20rem">
      <VersionCard {...args} />
    </Box>
  ),
};

export const DarkModeChanged: Story = { ...Changed, globals: { colorScheme: "dark" } };
