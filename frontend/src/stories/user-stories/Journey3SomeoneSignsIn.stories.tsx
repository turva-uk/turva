/**
 * User story 3: Someone signs in.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { SIGN_IN } from "./signIn";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/3. Someone signs in";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, SIGN_IN, 0),
  name: "1. The sign-in page",
};

export const Step02: Story = {
  ...stepStory(TITLE, SIGN_IN, 1),
  name: "2. Enter your details",
};

export const Step03: Story = {
  ...stepStory(TITLE, SIGN_IN, 2),
  name: "3. Your safety files",
};
