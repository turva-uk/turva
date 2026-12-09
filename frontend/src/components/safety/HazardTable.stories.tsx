/**
 * HazardTable Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import HazardTable from "./HazardTable";
import { PROMOTED_HAZARD, RAISED_HAZARD, SAMPLE_HAZARDS } from "@/test/safetyFile";

const meta: Meta<typeof HazardTable> = {
  title: "Safety/Hazard table",
  component: HazardTable,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof HazardTable>;

export const Default: Story = {
  args: { hazards: SAMPLE_HAZARDS, onSelect: fn() },
};

export const Empty: Story = { args: { hazards: [] } };

export const FromASupplier: Story = {
  args: { hazards: [...SAMPLE_HAZARDS, PROMOTED_HAZARD] },
};

/** A residual risk its CSO judged higher than the initial one says so under its badge. */
export const ResidualHigherThanInitial: Story = {
  args: { hazards: [...SAMPLE_HAZARDS, RAISED_HAZARD] },
};

export const DarkMode: Story = {
  ...Default,
  globals: { colorScheme: "dark" },
};
