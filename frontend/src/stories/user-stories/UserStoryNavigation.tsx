/**
 * UserStoryNavigation
 *
 * Back and forward buttons that hover in the bottom right of a user
 * story, so a reader can step through it like slides, with a note
 * beneath them that the panel is not part of the app.
 *
 * For Storybook only: it lives in src/stories/, which app code never
 * imports. A button with nothing to go to is disabled, so the first step
 * has no way back and the last no way on.
 */

import { Group } from "@mantine/core";
import IconButton from "@/components/button/IconButton";
import { IconArrowLeft, IconArrowRight } from "@/components/icons/appIcons";
import { StoryNote } from "@/stories/variants";
import classes from "./UserStoryNavigation.module.css";

/** What the note beneath the buttons says. */
export const NAVIGATION_NOTE = "Navigate story. This component is not part of the final app";

type Props = {
  /** Go to the step before; disabled when not given */
  onBack?: () => void;
  /** Go to the step after; disabled when not given */
  onForward?: () => void;
};

export default function UserStoryNavigation({ onBack, onForward }: Props) {
  return (
    <nav className={classes.panel} aria-label="User story">
      <Group justify="center" gap="sm">
        <IconButton
          icon={<IconArrowLeft />}
          aria-label="Previous step"
          variant="default"
          onClick={onBack}
          disabled={onBack === undefined}
        />
        <IconButton
          icon={<IconArrowRight />}
          aria-label="Next step"
          variant="default"
          onClick={onForward}
          disabled={onForward === undefined}
        />
      </Group>

      <StoryNote mt="xs">{NAVIGATION_NOTE}</StoryNote>
    </nav>
  );
}
