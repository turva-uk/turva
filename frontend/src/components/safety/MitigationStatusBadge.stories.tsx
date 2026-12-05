/**
 * MitigationStatusBadge Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { VariantRow, VariantStack } from "@/stories/variants";

import MitigationStatusBadge from "./MitigationStatusBadge";

const meta: Meta<typeof MitigationStatusBadge> = {
  title: "Safety/Mitigation status badge",
  component: MitigationStatusBadge,
  parameters: { layout: "padded" },
  args: { status: "implemented" },
};

export default meta;
type Story = StoryObj<typeof MitigationStatusBadge>;

export const Implemented: Story = {};

/** Every status, and one Turva does not know, shown as it came. */
export const AllStatuses: Story = {
  render: () => (
    <VariantStack>
      <VariantRow label="Proposed, implemented, verified, withdrawn, then a status Turva does not know">
        <MitigationStatusBadge status="proposed" />
        <MitigationStatusBadge status="implemented" />
        <MitigationStatusBadge status="verified" />
        <MitigationStatusBadge status="withdrawn" />
        <MitigationStatusBadge status="under review" />
      </VariantRow>
    </VariantStack>
  ),
};

export const DarkMode: Story = {
  ...AllStatuses,
  globals: { colorScheme: "dark" },
};
