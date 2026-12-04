/**
 * User story 4: An operator adds the organisation.
 *
 * A made-up terminal, as it is done today, then a page Turva could have
 * instead. The panel in the bottom right steps through the story; it is
 * not part of the app.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { OPERATOR_ADDS_THE_ORGANISATION } from "./operatorAddsTheOrganisation";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/4. An operator adds the organisation";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, OPERATOR_ADDS_THE_ORGANISATION, 0),
  name: "1. Add the organisation at the command line",
};

export const Step02: Story = {
  ...stepStory(TITLE, OPERATOR_ADDS_THE_ORGANISATION, 1),
  name: "2. Or a page for the operator",
  // The side bar in the made-up page marks where the page would live.
  parameters: { routerPath: "/organisations/new" },
};
