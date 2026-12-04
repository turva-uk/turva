/**
 * User story 1: Set up Turva on the client's server.
 *
 * Made-up terminals, since this happens at a command line on the server
 * and Turva has no page for it. The panel in the bottom right steps
 * through the story; it is not part of the app.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { SET_UP_TURVA } from "./setUpTurva";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/1. Set up Turva on the client's server";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, SET_UP_TURVA, 0),
  name: "1. Install Turva on site",
};
