/**
 * NotActivatedBadge Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import NotActivatedBadge from "./NotActivatedBadge";

const meta: Meta<typeof NotActivatedBadge> = {
  title: "Badge/Not activated badge",
  component: NotActivatedBadge,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof NotActivatedBadge>;

export const NotActivated: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Not activated")).toBeVisible();
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
