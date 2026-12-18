/**
 * User story 8: The administrator appoints the CSO.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { ADMINISTRATOR_APPOINTS_THE_CSO } from "./administratorAppointsTheCso";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/8. The administrator appoints the CSO";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 0),
  name: "1. Open the organisation",
};

export const Step02: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 1),
  name: "2. A new member",
};

export const Step03: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 2),
  name: "3. Appoint the colleague",
};

export const Step04: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 3),
  name: "4. Appoint themselves",
};

export const Step05: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 4),
  name: "5. Both appointed",
};

export const Step06: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 5),
  name: "6. Open the safety file",
};

export const Step07: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 6),
  name: "7. Open the file's clinical safety team",
};

export const Step08: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 7),
  name: "8. Adopt the file",
};

export const Step09: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 8),
  name: "9. Name the team",
};

export const Step10: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 9),
  name: "10. Name the colleague",
};

export const Step11: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_APPOINTS_THE_CSO, 10),
  name: "11. The clinical safety team",
};
