/**
 * Not yet in Turva's API: the safety posts in the file's organisation.
 *
 * OfficerList Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { aheadOfTheApi } from "@/stories/aheadOfTheApi";
import { fn } from "storybook/test";
import OfficerList from "./OfficerList";
import { SAMPLE_POSTS } from "@/test/safetyFile";

const meta: Meta<typeof OfficerList> = {
  decorators: [aheadOfTheApi("the safety posts in the file's organisation")],
  title: "Safety/Officer list",
  component: OfficerList,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof OfficerList>;

export const UnsupportedVerificationClaim: Story = {
  args: { posts: [{ ...SAMPLE_POSTS[0]!, registration_verified: true }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("GMC 7654321, not verified")).toBeVisible();
    await expect(canvas.getByText("Unsupported verification claim")).toBeVisible();
    await expect(canvas.getByText(/does not check professional registers/)).toBeVisible();
    // There as the list opens, so it is standing guidance, not an interruption.
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

export const Default: Story = { args: { posts: SAMPLE_POSTS } };

export const Editable: Story = {
  args: { posts: SAMPLE_POSTS, onEdit: fn() },
};

/**
 * The safety posts could not be read. On a page the red card shows under
 * the title, and the list says "Not available." in place; a story has no
 * title, so the card shows where it is written.
 */
export const Unavailable: Story = {
  args: { posts: [], error: "Turva could not read the safety posts. Try again." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("Safety posts unavailable");
    await expect(canvas.getByText("Not available.")).toBeVisible();
  },
};

export const DarkMode: Story = {
  ...Default,
  globals: { colorScheme: "dark" },
};
