/**
 * User story 5: The organisation gets an administrator.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { ORGANISATION_GETS_AN_ADMINISTRATOR } from "./organisationGetsAnAdministrator";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/5. The organisation gets an administrator";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, ORGANISATION_GETS_AN_ADMINISTRATOR, 0),
  name: "1. Your organisations (list)",
};

export const Step02: Story = {
  ...stepStory(TITLE, ORGANISATION_GETS_AN_ADMINISTRATOR, 1),
  name: "2. The organisation",
};
