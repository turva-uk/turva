/**
 * One step of a user story, in its kinds: a screenshot of a real view, a
 * view made up for the story, and commands at a terminal. A line beneath
 * each says which it is. The real stories, under "User stories", are
 * built from these.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { BaseCard } from "@/components/base-card";
import { BodyText, Heading } from "@/components/typography";
import type { MadeUpStep, ScreenshotStep } from "./steps";
import UserStoryStep from "./UserStoryStep";
import TerminalView from "./views/TerminalView";

const SCREENSHOT: ScreenshotStep = {
  title: "The page loads",
  caption:
    "While the page loads, Turva shows its belt spinner. A real story shows the app here.",
  image: "belt-spinner-still.png",
};

const MADE_UP: MadeUpStep = {
  title: "A view Turva does not have",
  caption: "Where a journey needs a view Turva does not have yet, the story makes one up.",
  view: () => (
    <BaseCard>
      <Heading>Sample view</Heading>
      <BodyText>Built from shared components, with sample data.</BodyText>
    </BaseCard>
  ),
};

const meta = {
  title: "User stories tools/Step",
  component: UserStoryStep,
  parameters: { layout: "padded" },
  args: { number: 2, total: 5, onBack: fn(), onForward: fn() },
} satisfies Meta<typeof UserStoryStep>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A screenshot of a real view. */
export const Screenshot: Story = {
  args: { step: SCREENSHOT },
};

/** A view made up for the story, rendered live, labelled a mock-up. */
export const MadeUpView: Story = {
  args: { step: MADE_UP },
};

/** Commands typed at a terminal, labelled as example commands. */
export const Terminal: Story = {
  args: {
    step: {
      title: "Run a command",
      caption: "Where a step happens at the command line, the story shows the commands.",
      plain: true,
      terminal: true,
      view: () => (
        <TerminalView
          label="Checking the time"
          lines={[{ command: "date" }, { output: "Fri  4 Dec 09:00:00 GMT 2026" }]}
        />
      ),
    },
  },
};
