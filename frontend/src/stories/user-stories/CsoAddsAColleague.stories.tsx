/**
 * User story: CSO adds a colleague.
 *
 * The demo organisation's administrator brings a colleague onto the demo
 * file's team, as screenshots of the real app after a made-up first step,
 * one step to a story. The panel in the bottom right steps through them;
 * it is not part of the app. Retake the screenshots with
 * `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { CSO_ADDS_A_COLLEAGUE } from "./csoAddsAColleague";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/CSO adds a colleague";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 0),
  name: "1. An operator creates the organisation",
};

export const Step02: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 1),
  name: "2. Your organisations",
};

export const Step03: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 2),
  name: "3. The organisation",
};

export const Step04: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 3),
  name: "4. Invite a colleague",
};

export const Step05: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 4),
  name: "5. Invitation sent",
};

export const Step06: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 5),
  name: "6. The invitation",
};

export const Step07: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 6),
  name: "7. Create an account",
};

export const Step08: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 7),
  name: "8. Email confirmed",
};

export const Step09: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 8),
  name: "9. Declare the role",
};

export const Step10: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 9),
  name: "10. Accept the invitation",
};

export const Step11: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 10),
  name: "11. Membership accepted",
};

export const Step12: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 11),
  name: "12. A new member",
};

export const Step13: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 12),
  name: "13. Appoint the colleague",
};

export const Step14: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 13),
  name: "14. Appoint themselves",
};

export const Step15: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 14),
  name: "15. Both appointed",
};

export const Step16: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 15),
  name: "16. Adopt the file",
};

export const Step17: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 16),
  name: "17. Name the colleague",
};

export const Step18: Story = {
  ...stepStory(TITLE, CSO_ADDS_A_COLLEAGUE, 17),
  name: "18. The file team",
};
