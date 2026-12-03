/**
 * User story: CSO getting started.
 *
 * A Clinical Safety Officer comes to Turva for the first time, as
 * screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { CSO_GETTING_STARTED } from "./csoGettingStarted";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/CSO getting started";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 0),
  name: "1. Create an account",
};

export const Step02: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 1),
  name: "2. Check your email",
};

export const Step03: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 2),
  name: "3. Confirm the address",
};

export const Step04: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 3),
  name: "4. Email confirmed",
};

export const Step05: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 4),
  name: "5. Your profile",
};

export const Step06: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 5),
  name: "6. Professional registration",
};

export const Step07: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 6),
  name: "7. Declare the role",
};

export const Step08: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 7),
  name: "8. Profile saved",
};

export const Step09: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 8),
  name: "9. No safety files yet",
};

export const Step10: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 9),
  name: "10. Create a safety file",
};

export const Step11: Story = {
  ...stepStory(TITLE, CSO_GETTING_STARTED, 10),
  name: "11. The new safety file",
};
