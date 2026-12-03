/**
 * What one step of a Storybook user story holds.
 *
 * A step shows either a screenshot of a real view, as it is today, or a
 * view made up in Storybook for something Turva does not have yet. No
 * step changes a real view.
 */

import type { ReactNode } from "react";

/** What every step has. */
type StepText = {
  /** What happens, in a few words: "The CSO signs in" */
  title: string;
  /** A sentence or two on what the reader is looking at */
  caption: string;
};

/** A step that shows a screenshot of a real view. */
export type ScreenshotStep = StepText & {
  /** The screenshot, beneath `public/`: "user-stories/<story>/01-sign-in.png" */
  image: string;
};

/** A step that shows a view made up for the story, rendered live. */
export type MadeUpStep = StepText & {
  /** The made-up view, built from shared components with sample data */
  view: () => ReactNode;
};

/** One step of a user story. */
export type Step = ScreenshotStep | MadeUpStep;

/** Whether *step* shows a made-up view rather than a screenshot. */
export function isMadeUpStep(step: Step): step is MadeUpStep {
  return "view" in step;
}
