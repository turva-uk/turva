/**
 * EvidenceStandingBadge Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { VariantRow, VariantStack } from "@/stories/variants";

import EvidenceStandingBadge from "./EvidenceStandingBadge";

const meta: Meta<typeof EvidenceStandingBadge> = {
  title: "Safety/Evidence standing badge",
  component: EvidenceStandingBadge,
  parameters: { layout: "padded" },
  args: { standing: "waiting" },
};

export default meta;
type Story = StoryObj<typeof EvidenceStandingBadge>;

export const Waiting: Story = {};

/** Every standing a submission can have. */
export const AllStandings: Story = {
  render: () => (
    <VariantStack>
      <VariantRow label="Waiting, verified, returned, replaced">
        <EvidenceStandingBadge standing="waiting" />
        <EvidenceStandingBadge standing="verified" />
        <EvidenceStandingBadge standing="returned" />
        <EvidenceStandingBadge standing="replaced" />
      </VariantRow>
    </VariantStack>
  ),
};

export const DarkMode: Story = {
  ...AllStandings,
  globals: { colorScheme: "dark" },
};
