/**
 * User story 9: The CSO uploads the supplier's DCB0129.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { UPLOAD_THE_DCB0129_STEPS } from "./uploadTheDcb0129";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/9. The CSO uploads the supplier's DCB0129";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 0),
  name: "1. The safety file",
};

export const Step02: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 1),
  name: "2. Say whose document it is",
};

export const Step03: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 2),
  name: "3. An old Word document is refused",
};

export const Step04: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 3),
  name: "4. Kept as received",
};

export const Step05: Story = {
  ...stepStory(TITLE, UPLOAD_THE_DCB0129_STEPS, 4),
  name: "5. In the audit trail",
};
