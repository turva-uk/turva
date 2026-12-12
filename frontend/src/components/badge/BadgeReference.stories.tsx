/**
 * Badge Reference Storybook Stories
 *
 * Displays all available badge colours and loading states.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge, Box, Stack } from "@mantine/core";
import { expect, within } from "storybook/test";
import { VariantRow } from "@/stories/variants";
import { badgeColours, BADGE_VARIANT, type BadgeColour } from "./badgeColours";
import BadgeSkeleton from "./BadgeSkeleton";
import ActiveStatusBadge from "./ActiveStatusBadge";

const meta: Meta = {
  title: "Badge/Reference",
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj;

const allColours = Object.entries(badgeColours) as [
  BadgeColour,
  { bg: string; text: string },
][];

/**
 * All available badge colours displayed in a column, then the loading
 * placeholder under its own label. The placeholder has no text, so without
 * the label it reads as a badge that has lost its words.
 */
export const AllColours: Story = {
  render: () => (
    <Stack gap="md" align="flex-start">
      {allColours.map(([name, { bg, text }]) => (
        <Badge key={name} color={bg} c={text} variant={BADGE_VARIANT}>
          {name}
        </Badge>
      ))}
      <VariantRow label="Loading" horizontal={false}>
        <BadgeSkeleton />
      </VariantRow>
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badges = canvasElement.querySelectorAll<HTMLElement>(".mantine-Badge-root");

    await expect(badges).toHaveLength(allColours.length);
    for (const [name] of allColours) {
      await expect(canvas.getByText(name)).toBeVisible();
    }

    const label = canvas.getByText("Loading");
    const placeholder = label.parentElement!.querySelector(".mantine-Skeleton-root");

    await expect(placeholder).not.toBeNull();
    await expect(label.compareDocumentPosition(placeholder!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  },
};

/** Loading skeleton. */
export const Loading: Story = {
  render: () => <ActiveStatusBadge active={true} isLoading />,
};

/**
 * Long labels stay complete at the same font size, wrapping within the
 * container instead of overflowing it or being replaced by an ellipsis.
 */
export const NarrowContainer: Story = {
  render: () => (
    <Box w={160}>
      <Stack gap="md" align="flex-start">
        <Badge
          color={badgeColours.warning.bg}
          c={badgeColours.warning.text}
          variant={BADGE_VARIANT}
          radius="xl"
        >
          Awaiting supervisor sign-off
        </Badge>
        <Badge
          color={badgeColours.info.bg}
          c={badgeColours.info.text}
          variant={BADGE_VARIANT}
          radius="xl"
        >
          Electroencephalography
        </Badge>
      </Stack>
    </Box>
  ),
  play: async ({ canvasElement }) => {
    for (const badge of canvasElement.querySelectorAll<HTMLElement>(".mantine-Badge-root")) {
      const bounds = badge.getBoundingClientRect();
      const container = badge.parentElement!.getBoundingClientRect();
      await expect(bounds.right).toBeLessThanOrEqual(container.right + 1);
      await expect(badge.scrollWidth).toBeLessThanOrEqual(badge.clientWidth + 1);
    }
  },
};

export const UnbrokenLabel: Story = {
  render: () => (
    <Box w={160}>
      <Badge>DCB0160DeploymentSafetyCaseReview</Badge>
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const badge = canvasElement.querySelector<HTMLElement>(".mantine-Badge-root")!;
    await expect(badge.getBoundingClientRect().width).toBeLessThanOrEqual(160);
    await expect(badge.scrollWidth).toBeLessThanOrEqual(badge.clientWidth + 1);
  },
};

export const DarkMode: Story = {
  ...AllColours,
  globals: { colorScheme: "dark" },
};
