/**
 * UnavailableBadge Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import UnavailableBadge from "./UnavailableBadge";

const meta: Meta<typeof UnavailableBadge> = {
  title: "Safety/Unavailable badge",
  component: UnavailableBadge,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UnavailableBadge>;

export const Unavailable: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Unavailable")).toBeVisible();
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
