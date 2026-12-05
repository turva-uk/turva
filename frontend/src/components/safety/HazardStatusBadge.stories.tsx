/**
 * HazardStatusBadge Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { VariantRow, VariantStack } from "@/stories/variants";

import HazardStatusBadge from "./HazardStatusBadge";

const meta: Meta<typeof HazardStatusBadge> = {
  title: "Safety/Hazard status badge",
  component: HazardStatusBadge,
  parameters: { layout: "padded" },
  args: { status: "open" },
};

export default meta;
type Story = StoryObj<typeof HazardStatusBadge>;

export const Open: Story = {};

/** Every status, and one Turva does not know, shown as it came. */
export const AllStatuses: Story = {
  render: () => (
    <VariantStack>
      <VariantRow label="Open, closed, transferred, then a status Turva does not know">
        <HazardStatusBadge status="open" />
        <HazardStatusBadge status="closed" />
        <HazardStatusBadge status="transferred" />
        <HazardStatusBadge status="under review" />
      </VariantRow>
    </VariantStack>
  ),
};

export const DarkMode: Story = {
  ...AllStatuses,
  globals: { colorScheme: "dark" },
};
