/**
 * User story 12: Preparing the DCB0160 document: control a hazard.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { CONTROL_A_HAZARD } from "./controlAHazard";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/12. Preparing the DCB0160 document: control a hazard";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 0),
  name: "1. Your safety files",
};

export const Step02: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 1),
  name: "2. The safety file",
};

export const Step03: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 2),
  name: "3. The hazard log",
};

export const Step04: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 3),
  name: "4. A hazard to control",
};

export const Step05: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 4),
  name: "5. Record a mitigation",
};

export const Step06: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 5),
  name: "6. Describe the mitigation",
};

export const Step07: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 6),
  name: "7. Mitigation saved",
};

export const Step08: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 7),
  name: "8. The hazard lists it",
};

export const Step09: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 8),
  name: "9. Back to the safety file",
};

export const Step10: Story = {
  ...stepStory(TITLE, CONTROL_A_HAZARD, 9),
  name: "10. In the mitigations",
};
