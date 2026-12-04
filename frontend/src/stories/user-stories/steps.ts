/**
 * What one step of a Storybook user story holds.
 *
 * A step shows either a screenshot of a real view, as it is today, or a
 * view made up in Storybook for something Turva does not have yet. No
 * step changes a real view. A line beneath each picture says which it is.
 */

import type { ReactNode } from "react";

/** What every step has. */
type StepText = {
  /** What happens, in a few words: "The CSO signs in" */
  title: string;
  /** A sentence or two on what the reader is looking at */
  caption: string;
};

/** The label above one highlight, if it has one. */
export type HighlightLabel = {
  label?: string;
  /** Draw the label on a white patch, where it has to sit over text */
  onWhite?: boolean;
};

/** A step that shows a screenshot of a real view. */
export type ScreenshotStep = StepText & {
  /** The screenshot, beneath `public/`: "user-stories/<story>/01-sign-in.png" */
  image: string;
  /**
   * Point at an element in the screenshot, where the screenshot run
   * recorded it, with an optional label above: "Press this". Several
   * elements take a list, in the order the run recorded them.
   */
  highlight?: HighlightLabel | readonly HighlightLabel[];
};

/** A step that shows a view made up for the story, rendered live. */
export type MadeUpStep = StepText & {
  /** The made-up view, built from shared components with sample data */
  view: () => ReactNode;
  /** Shown as it is, without the dashed edge, such as a terminal */
  plain?: boolean;
  /** Commands typed at a terminal, rather than a page of the app */
  terminal?: boolean;
};

/** One step of a user story. */
export type Step = ScreenshotStep | MadeUpStep;

/** Whether *step* shows a made-up view rather than a screenshot. */
export function isMadeUpStep(step: Step): step is MadeUpStep {
  return "view" in step;
}

/** What the line beneath each kind of picture says. */
export const SOURCE_LABELS = {
  real: "Real page in Turva",
  mockUp: "Mock-up: a page we could build",
  terminal: "Example commands",
} as const;

/** Whether *step*'s picture is a real page, a mock-up or example commands. */
export function sourceLabel(step: Step): string {
  if (!isMadeUpStep(step)) {
    return SOURCE_LABELS.real;
  }

  return step.terminal ? SOURCE_LABELS.terminal : SOURCE_LABELS.mockUp;
}
