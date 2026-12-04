/**
 * The Storybook story for one step of a user story, with back and
 * forward linked to the stories either side.
 *
 * Storybook needs each story as an export of its own, and reads a story's
 * id only from the export's name, so each story file writes its exports
 * out, `Step01` to the last, with their names, and spreads this into each.
 */

import { linkTo } from "@storybook/addon-links";
import type { StoryObj } from "@storybook/react-vite";
import { storyNameFromExport } from "storybook/internal/csf";
import type { Step } from "./steps";
import UserStoryStep from "./UserStoryStep";

type Story = StoryObj<typeof UserStoryStep>;

/** The export name of step *index*, counting from 0: Step01, Step02. */
export function exportName(index: number): string {
  return `Step${String(index + 1).padStart(2, "0")}`;
}

/**
 * What linkTo needs to reach step *index*. A story's id comes from its
 * export's name as Storybook reads it, Step01 as "Step 01", not from the
 * name shown in the side bar.
 */
export function linkName(index: number): string {
  return storyNameFromExport(exportName(index));
}

/** The story for step *index* of *steps*, counting from 0. */
export function stepStory(title: string, steps: readonly Step[], index: number): Story {
  const total = steps.length;
  const current = steps[index];

  if (current === undefined) {
    throw new RangeError(`${title} has no step ${index + 1}`);
  }

  const back = index > 0 ? linkTo(title, linkName(index - 1)) : undefined;
  const forward = index < total - 1 ? linkTo(title, linkName(index + 1)) : undefined;

  return {
    render: () => (
      <UserStoryStep
        step={current}
        number={index + 1}
        total={total}
        onBack={back}
        onForward={forward}
      />
    ),
  };
}
