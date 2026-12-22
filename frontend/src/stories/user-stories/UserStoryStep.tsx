/**
 * UserStoryStep
 *
 * One step of a Storybook user story: which step it is, what is
 * happening, and either a screenshot of the real app at that point or a
 * view made up for the story, with UserStoryNavigation hovering in the
 * bottom right to move on or back. A screenshot can carry a Highlight,
 * pointing at what to look at or press.
 *
 * A made-up view is rendered live inside a dashed edge, unless the step
 * is plain, such as a terminal, so it keeps up with the shared
 * components it is built from. A line beneath the picture, on the right,
 * says whether it is a real page, a mock-up or example commands. For
 * Storybook only: it lives in src/stories/, which app code never imports.
 */

import { Box, Stack } from "@mantine/core";
import { useState } from "react";
import { Image } from "@/components/images";
import { BodyText, Heading } from "@/components/typography";
import { Highlight } from "@/components/highlight";
import { highlightBoxes } from "./highlights";
import {
  isMadeUpStep,
  sourceLabel,
  type HighlightLabel,
  type ScreenshotStep,
  type Step,
} from "./steps";
import UserStoryNavigation from "./UserStoryNavigation";
import classes from "./UserStoryStep.module.css";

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

/** The highlights the screenshot run recorded for *image*, each with its label. */
function HighlightsFor({
  image,
  labels,
}: {
  image: string;
  labels: HighlightLabel | readonly HighlightLabel[];
}) {
  const asked = [labels].flat();

  return highlightBoxes(image).map((box, index) => (
    <Highlight
      key={index}
      box={box}
      label={asked[index]?.label}
      onWhite={asked[index]?.onWhite}
    />
  ));
}

/**
 * The step's screenshot, with its highlights once the picture has loaded.
 * They sit by fractions of the picture's size, so until it has loaded they
 * would all crowd at its top.
 */
function Screenshot({ step }: { step: ScreenshotStep }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <Box className={`${classes.area} ${classes.picture}`} data-highlight-area>
      <Image
        src={`${import.meta.env.BASE_URL}${step.image}`}
        alt={`Screenshot: ${step.title}`}
        className={classes.screenshot}
        onLoad={() => setLoaded(true)}
      />
      {loaded && step.highlight && <HighlightsFor image={step.image} labels={step.highlight} />}
    </Box>
  );
}

export default function UserStoryStep({ step, number, total, onBack, onForward }: Props) {
  return (
    <>
      <Stack gap="sm" className={classes.page}>
        <Heading>{`Step ${number} of ${total}: ${step.title}`}</Heading>
        <BodyText>{step.caption}</BodyText>

        {isMadeUpStep(step) ? (
          <Box
            className={step.plain ? classes.area : `${classes.area} ${classes.madeUp}`}
            data-highlight-area
          >
            {step.view()}
          </Box>
        ) : (
          // Keyed by the picture, so a new step waits for its own picture.
          <Screenshot key={step.image} step={step} />
        )}

        <BodyText justify="right">{sourceLabel(step)}</BodyText>
      </Stack>

      <UserStoryNavigation onBack={onBack} onForward={onForward} />
    </>
  );
}
