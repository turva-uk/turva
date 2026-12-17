/**
 * HazardDetail Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { Stack } from "@mantine/core";
import ActionCard from "@/components/action-card";
import { IconShieldPlus } from "@/components/icons/appIcons";
import { StoryNote } from "@/stories/variants";
import HazardDetail from "./HazardDetail";
import {
  PROMOTED_HAZARD,
  BLOCKING_HAZARD,
  MITIGATED_HAZARD,
  RAISED_HAZARD,
  SAMPLE_HAZARD_OPTIONS,
  SAMPLE_MITIGATIONS,
  UNASSESSED_HAZARD,
} from "@/test/safetyFile";

const meta: Meta<typeof HazardDetail> = {
  title: "Safety/Hazard detail",
  component: HazardDetail,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <Stack>
        <Story />
        <StoryNote>
          Fictional recorded evidence for interface testing. These sample claims have not been
          clinically assessed or approved.
        </StoryNote>
      </Stack>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof HazardDetail>;

export const Mitigated: Story = {
  args: {
    hazard: MITIGATED_HAZARD,
    mitigations: SAMPLE_MITIGATIONS,
    options: SAMPLE_HAZARD_OPTIONS,
  },
};

export const FromASupplier: Story = {
  args: {
    hazard: PROMOTED_HAZARD,
    mitigations: SAMPLE_MITIGATIONS,
    options: SAMPLE_HAZARD_OPTIONS,
    onSelectSource: fn(),
  },
};

export const BlocksGoLive: Story = {
  args: {
    hazard: BLOCKING_HAZARD,
    mitigations: SAMPLE_MITIGATIONS,
    options: SAMPLE_HAZARD_OPTIONS,
  },
};

/** Its CSO judged the residual risk higher than the initial one, and said why. */
export const ResidualHigherThanInitial: Story = {
  args: {
    hazard: RAISED_HAZARD,
    mitigations: SAMPLE_MITIGATIONS,
    options: SAMPLE_HAZARD_OPTIONS,
  },
};

/** Waiting for its residual assessment, so it counts as the highest risk and blocks go-live. */
export const ResidualNotYetAssessed: Story = {
  args: {
    hazard: UNASSESSED_HAZARD,
    mitigations: SAMPLE_MITIGATIONS,
    options: SAMPLE_HAZARD_OPTIONS,
  },
};

/** Without `hazard-options/`, each score shows as its number. */
export const WithoutOptions: Story = {
  args: { hazard: MITIGATED_HAZARD, mitigations: SAMPLE_MITIGATIONS },
};

export const DarkMode: Story = {
  ...Mitigated,
  globals: { colorScheme: "dark" },
};

/** No mitigation recorded, shown to someone who may record one. */
export const NoMitigationsYet: Story = {
  args: {
    hazard: RAISED_HAZARD,
    mitigations: SAMPLE_MITIGATIONS,
    options: SAMPLE_HAZARD_OPTIONS,
    mitigationEmptyAction: (
      <ActionCard
        icon={<IconShieldPlus />}
        title="No mitigations linked yet"
        subtitle="Record a mitigation that controls this hazard."
        buttonLabel="Record a mitigation for this hazard"
        onClick={fn()}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      canvas.getByRole("button", { name: "Record a mitigation for this hazard" }),
    ).toBeVisible();
    await expect(canvas.queryByText("No linked mitigations recorded.")).toBeNull();
  },
};

export const MissingLinkedEvidence: Story = {
  args: { hazard: MITIGATED_HAZARD, mitigations: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("MIT-001");
    await expect(canvas.queryByText("No mitigation is recorded against it.")).toBeNull();
  },
};

export const ClosedWithHighResidualRisk: Story = {
  args: {
    hazard: {
      ...BLOCKING_HAZARD,
      status: "closed",
      justification: "Fictional recorded closure; the assessment is unchanged.",
    },
    mitigations: [],
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/does not by itself reduce that assessment/),
    ).toBeVisible();
  },
};
