/**
 * The panel that steps through a user story, at the first, a middle and
 * the last step. It hovers in the bottom right of the canvas.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import UserStoryNavigation from "./UserStoryNavigation";

const meta = {
  title: "User stories/Frame/Navigation",
  component: UserStoryNavigation,
  parameters: { layout: "padded" },
} satisfies Meta<typeof UserStoryNavigation>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first step: no way back. */
export const FirstStep: Story = {
  args: { onForward: fn() },
};

/** A middle step: back and forward. */
export const MiddleStep: Story = {
  args: { onBack: fn(), onForward: fn() },
};

/** The last step: no way on. */
export const LastStep: Story = {
  args: { onBack: fn() },
};
