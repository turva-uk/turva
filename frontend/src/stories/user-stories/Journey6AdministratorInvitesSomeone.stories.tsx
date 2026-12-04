/**
 * User story 6: The administrator invites someone.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { ADMINISTRATOR_INVITES_SOMEONE } from "./administratorInvitesSomeone";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/6. The administrator invites someone";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_INVITES_SOMEONE, 0),
  name: "1. Open the organisation",
};

export const Step02: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_INVITES_SOMEONE, 1),
  name: "2. Send an invitation",
};

export const Step03: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_INVITES_SOMEONE, 2),
  name: "3. Invite a colleague",
};

export const Step04: Story = {
  ...stepStory(TITLE, ADMINISTRATOR_INVITES_SOMEONE, 3),
  name: "4. Invitation sent",
};
