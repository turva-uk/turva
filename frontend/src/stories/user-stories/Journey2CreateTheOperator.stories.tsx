/**
 * User story 2: Create the operator.
 *
 * Made-up terminals, since this happens at a command line on the server
 * and Turva has no page for it. The panel in the bottom right steps
 * through the story; it is not part of the app.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { CREATE_THE_OPERATOR } from "./createTheOperator";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/2. Create the operator";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, CREATE_THE_OPERATOR, 0),
  name: "1. Create the operator's account",
};
