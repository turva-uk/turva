/**
 * HazardScores Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import HazardScores from "./HazardScores";
import { MITIGATED_HAZARD, SAMPLE_HAZARD_OPTIONS } from "@/test/safetyFile";

const meta: Meta<typeof HazardScores> = {
  title: "Safety/Hazard scores",
  component: HazardScores,
  parameters: { layout: "padded" },
  args: {
    title: "Initial hazard scores",
    assessment: MITIGATED_HAZARD.initial,
    options: SAMPLE_HAZARD_OPTIONS,
  },
};

export default meta;
type Story = StoryObj<typeof HazardScores>;

export const Initial: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Initial hazard scores" })).toBeVisible();
    await expect(canvas.getByTestId("hazard-score-severity")).toHaveTextContent(
      /^Severity:\s*4\s*Major$/,
    );
    await expect(canvas.getByRole("img", { name: /^Risk level 4/ })).toBeVisible();
  },
};

export const Residual: Story = {
  args: { title: "Residual hazard scores", assessment: MITIGATED_HAZARD.residual },
};

export const WithoutTheScoresWords: Story = {
  args: { options: undefined },
};

export const NotYetAssessed: Story = {
  args: { title: "Residual hazard scores", assessment: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("hazard-score-risk")).toHaveTextContent(
      /^Risk:\s*Not scored$/,
    );
    await expect(canvas.getByText(/^Not yet assessed\./)).toBeVisible();
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
