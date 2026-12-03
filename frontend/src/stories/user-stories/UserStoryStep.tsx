/**
 * UserStoryStep
 *
 * One step of a Storybook user story: which step it is, what is
 * happening, and either a screenshot of the real app at that point or a
 * view made up for the story, with UserStoryNavigation hovering in the
 * bottom right to move on or back.
 *
 * A made-up view is rendered live, beneath a note saying Turva does not
 * have it yet, so it keeps up with the shared components it is built
 * from. For Storybook only: it lives in src/stories/, which app code
 * never imports.
 */

import { Box, Stack } from "@mantine/core";
import { Image } from "@/components/images";
import { BodyText, Heading } from "@/components/typography";
import { StoryNote } from "@/stories/variants";
import { isMadeUpStep, type Step } from "./steps";
import UserStoryNavigation from "./UserStoryNavigation";
import classes from "./UserStoryStep.module.css";

/** What the note above a made-up view says. */
export const MADE_UP_NOTE = "Made up for this story: Turva does not have this view yet";

type Props = {
  /** The step to show */
  step: Step;
  /** Its place in the story, counting from 1 */
  number: number;
  /** How many steps the story has */
  total: number;
  /** Go to the step before; none on the first step */
  onBack?: () => void;
  /** Go to the step after; none on the last step */
  onForward?: () => void;
};

export default function UserStoryStep({ step, number, total, onBack, onForward }: Props) {
  return (
    <>
      <Stack gap="sm" className={classes.page}>
        <Heading>{`Step ${number} of ${total}: ${step.title}`}</Heading>
        <BodyText>{step.caption}</BodyText>

        {isMadeUpStep(step) ? (
          <>
            <StoryNote mt={0}>{MADE_UP_NOTE}</StoryNote>
            <Box className={classes.madeUp}>{step.view()}</Box>
          </>
        ) : (
          <Image
            src={`${import.meta.env.BASE_URL}${step.image}`}
            alt={`Screenshot: ${step.title}`}
            className={classes.screenshot}
          />
        )}
      </Stack>

      <UserStoryNavigation onBack={onBack} onForward={onForward} />
    </>
  );
}
