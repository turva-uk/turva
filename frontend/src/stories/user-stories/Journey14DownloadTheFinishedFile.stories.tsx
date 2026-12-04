/**
 * User story 14: Download the signed off DCB0160.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { DOWNLOAD_THE_FINISHED_FILE_STEPS } from "./downloadTheFinishedFile";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/14. Download the signed off DCB0160";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, DOWNLOAD_THE_FINISHED_FILE_STEPS, 0),
  name: "1. The safety file",
};

export const Step02: Story = {
  ...stepStory(TITLE, DOWNLOAD_THE_FINISHED_FILE_STEPS, 1),
  name: "2. Download the draft",
};

export const Step03: Story = {
  ...stepStory(TITLE, DOWNLOAD_THE_FINISHED_FILE_STEPS, 2),
  name: "3. The cover page",
};
