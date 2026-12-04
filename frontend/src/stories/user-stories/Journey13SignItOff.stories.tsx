/**
 * User story 13: CSO signs off the DCB0160.
 *
 * Turva has no sign-off yet, so every step is a page made up in Storybook,
 * inside the app's own frame, with sample data. The panel in the bottom
 * right steps through the story; it is not part of the app.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { SIGN_IT_OFF_STEPS } from "./signItOff";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/13. CSO signs off the DCB0160";

// The side bar in each made-up page marks the safety file.
const FILE_PATH = "/safety-files/demo-bp-at-home";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, SIGN_IT_OFF_STEPS, 0),
  name: "1. The file is ready",
  parameters: { routerPath: FILE_PATH },
};

export const Step02: Story = {
  ...stepStory(TITLE, SIGN_IT_OFF_STEPS, 1),
  name: "2. What is being signed",
  parameters: { routerPath: FILE_PATH },
};

export const Step03: Story = {
  ...stepStory(TITLE, SIGN_IT_OFF_STEPS, 2),
  name: "3. Confirm it is them",
  parameters: { routerPath: FILE_PATH },
};

export const Step04: Story = {
  ...stepStory(TITLE, SIGN_IT_OFF_STEPS, 3),
  name: "4. Signed off",
  parameters: { routerPath: FILE_PATH },
};

export const Step05: Story = {
  ...stepStory(TITLE, SIGN_IT_OFF_STEPS, 4),
  name: "5. In the audit trail",
  parameters: { routerPath: FILE_PATH },
};

export const Step06: Story = {
  ...stepStory(TITLE, SIGN_IT_OFF_STEPS, 5),
  name: "6. A change after sign-off",
  parameters: { routerPath: FILE_PATH },
};
