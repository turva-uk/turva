/**
 * User story 7: The invited person joins.
 *
 * Steps of the real app, or made up where Turva could do better, one step
 * to a story. The panel in the bottom right steps through them; it is not
 * part of the app. Retake the screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { INVITED_PERSON_JOINS } from "./invitedPersonJoins";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/7. The invited person joins";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, INVITED_PERSON_JOINS, 0),
  name: "1. The invitation email",
};

export const Step02: Story = {
  ...stepStory(TITLE, INVITED_PERSON_JOINS, 1),
  name: "2. The invitation",
};

export const Step03: Story = {
  ...stepStory(TITLE, INVITED_PERSON_JOINS, 2),
  name: "3. Create your account",
};

export const Step04: Story = {
  ...stepStory(TITLE, INVITED_PERSON_JOINS, 3),
  name: "4. Accept the invitation",
  parameters: { routerPath: "/organisations" },
};

export const Step05: Story = {
  ...stepStory(TITLE, INVITED_PERSON_JOINS, 4),
  name: "5. Membership accepted",
  parameters: { routerPath: "/organisations" },
};

export const Step06: Story = {
  ...stepStory(TITLE, INVITED_PERSON_JOINS, 5),
  name: "6. Declare the role",
};
