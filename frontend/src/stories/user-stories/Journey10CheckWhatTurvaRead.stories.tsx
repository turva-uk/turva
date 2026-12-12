/**
 * User story 10: CSO reads over import from DCB0129.
 *
 * Screenshots of the real app, one step to a story. The panel in the
 * bottom right steps through them; it is not part of the app. Retake the
 * screenshots with `just user-story-screenshots`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { CHECK_WHAT_TURVA_READ_STEPS } from "./checkWhatTurvaRead";
import { stepStory } from "./stepStory";
import UserStoryStep from "./UserStoryStep";

const TITLE = "User stories/10. CSO reads over import from DCB0129";

const meta: Meta<typeof UserStoryStep> = {
  title: TITLE,
  component: UserStoryStep,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof UserStoryStep>;

export const Step01: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 0),
  name: "1. Your safety files",
};

export const Step02: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 1),
  name: "2. The supplier's document",
};

export const Step03: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 2),
  name: "3. Field names extraction",
};

export const Step04: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 3),
  name: "4. Supplier extractions",
};

export const Step05: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 4),
  name: "5. Each row beside its source",
};

export const Step06: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 5),
  name: "6. Add it, in the CSO's words",
};

export const Step07: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 6),
  name: "7. Leave one out, with a reason",
};

export const Step08: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 7),
  name: "8. The row Turva could not read",
};

export const Step09: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 8),
  name: "9. Reviewed",
};

export const Step10: Story = {
  ...stepStory(TITLE, CHECK_WHAT_TURVA_READ_STEPS, 9),
  name: "10. In the hazard log",
};
