/**
 * NdaBadge Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import NdaBadge from "./NdaBadge";

const meta: Meta<typeof NdaBadge> = {
  title: "Safety/NDA badge",
  component: NdaBadge,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof NdaBadge>;

export const UnderAnNda: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Under NDA: not shareable")).toBeVisible();
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
