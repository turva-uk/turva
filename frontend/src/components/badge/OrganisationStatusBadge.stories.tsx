/**
 * OrganisationStatusBadge Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import OrganisationStatusBadge from "./OrganisationStatusBadge";

const meta: Meta<typeof OrganisationStatusBadge> = {
  title: "Badge/Organisation status badge",
  component: OrganisationStatusBadge,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof OrganisationStatusBadge>;

export const Active: Story = {
  args: { activated: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Active")).toBeVisible();
  },
};

export const NotActivated: Story = {
  args: { activated: false },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Not activated")).toBeVisible();
  },
};

export const DarkMode: Story = {
  args: { activated: true },
  globals: { colorScheme: "dark" },
};
