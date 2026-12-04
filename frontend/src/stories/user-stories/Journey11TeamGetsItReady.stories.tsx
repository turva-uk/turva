/**
 * User story 11: Preparing the DCB0160 document: record a new hazard.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { TEAM_GETS_IT_READY } from "./teamGetsItReady";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/11. Preparing the DCB0160 document: record a new hazard";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, TEAM_GETS_IT_READY, 0),
  name: "1. The safety file",
};

export const Step02: Story = {
  ...stepStory(TITLE, TEAM_GETS_IT_READY, 1),
  name: "2. The hazard log",
};

export const Step03: Story = {
  ...stepStory(TITLE, TEAM_GETS_IT_READY, 2),
  name: "3. Record a new hazard",
};

export const Step04: Story = {
  ...stepStory(TITLE, TEAM_GETS_IT_READY, 3),
  name: "4. Describe the hazard",
};

export const Step05: Story = {
  ...stepStory(TITLE, TEAM_GETS_IT_READY, 4),
  name: "5. Score its risk",
};

export const Step06: Story = {
  ...stepStory(TITLE, TEAM_GETS_IT_READY, 5),
  name: "6. Hazard saved",
};

export const Step07: Story = {
  ...stepStory(TITLE, TEAM_GETS_IT_READY, 6),
  name: "7. In the log",
};
