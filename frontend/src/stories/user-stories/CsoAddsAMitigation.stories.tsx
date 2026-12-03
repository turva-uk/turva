/**
 * User story: CSO adds a mitigation.
 *
 * The demo file's Clinical Safety Officer records a control for a hazard,
 * as screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { CSO_ADDS_A_MITIGATION } from "./csoAddsAMitigation";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/CSO adds a mitigation";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_MITIGATION, 0),
  name: "1. The hazard",
};

export const Step02: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_MITIGATION, 1),
  name: "2. Record a mitigation",
};

export const Step03: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_MITIGATION, 2),
  name: "3. Describe it",
};

export const Step04: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_MITIGATION, 3),
  name: "4. Saved",
};

export const Step05: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_MITIGATION, 4),
  name: "5. The hazard lists it",
};

export const Step06: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_MITIGATION, 5),
  name: "6. In the mitigations",
};
