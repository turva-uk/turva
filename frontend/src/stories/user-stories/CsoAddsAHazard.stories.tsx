/**
 * User story: CSO adds a hazard.
 *
 * The demo file's Clinical Safety Officer adds a hazard and scores its
 * risk, as screenshots of the real app, one step to a story. The panel in
 * the bottom right steps through them; it is not part of the app. Retake
 * the screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { CSO_ADDS_A_HAZARD } from "./csoAddsAHazard";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/CSO adds a hazard";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_HAZARD, 0),
  name: "1. Sign in",
};

export const Step02: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_HAZARD, 1),
  name: "2. Your safety files",
};

export const Step03: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_HAZARD, 2),
  name: "3. The safety file",
};

export const Step04: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_HAZARD, 3),
  name: "4. The hazard log",
};

export const Step05: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_HAZARD, 4),
  name: "5. Describe the hazard",
};

export const Step06: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_HAZARD, 5),
  name: "6. Score its risk",
};

export const Step07: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_HAZARD, 6),
  name: "7. Saved",
};

export const Step08: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_HAZARD, 7),
  name: "8. In the log",
};
