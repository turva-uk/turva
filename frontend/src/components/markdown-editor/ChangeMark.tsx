/**
 * ChangeMark Component
 *
 * A stretch of a document marked as changed, after a save met a newer
 * version. It has two zones, so nobody takes Turva's words for the
 * document's own:
 *
 * - **A tinted strip** across the top, the same for every kind of change,
 *   holding everything that is Turva's: a bold label saying whose change
 *   it is, any detail such as who saved it or what was decided, the
 *   decision buttons, and a switch between views.
 * - **The document's text** beneath, on the page's own background.
 *
 * A bar down the left edge, in the colour of whose change it is, runs the
 * height of both.
 *
 * The label says it in words, so the colour is never the only sign
 * (WCAG 2.2, use of colour). The strip is never part of the text: the
 * editor never writes it, and it cannot be typed into.
 *
 * The atom the conflict parts are built on: `CarriedChangePart` for the
 * person's own change, `TheirChangePart` for somebody else's, and
 * `ClashPart` for a part both changed.
 *
 * @example
 * ```tsx
 * <ChangeMark
 *   tone="mine"
 *   label="Your change, carried over"
 *   detail={<BodyText>Keep your change, drop it, or edit it.</BodyText>}
 *   actions={<Button onClick={keep}>Keep</Button>}
 * >
 *   <MarkdownView source={text} />
 * </ChangeMark>
 * ```
 */
import { Box, Group, Stack } from "@mantine/core";
import { useId, type ReactNode } from "react";

import { BodyTextBold } from "@/components/typography";
import classes from "./ChangeMark.module.css";

/** Whose change it is, which sets the bar's colour. */
export type ChangeTone = "mine" | "theirs" | "clash" | "decided";

export interface ChangeMarkProps {
  /** Whose change it is: the person's own, somebody else's, both, or one already decided */
  tone: ChangeTone;
  /** The bold label in the strip, such as "Your change, carried over" */
  label: ReactNode;
  /** Turva's words under the label, such as who saved the change or what was decided */
  detail?: ReactNode;
  /** The decision buttons, beside the label, or beneath it where the strip is narrow */
  actions?: ReactNode;
  /** A switch between views of the part, across the strip under the label */
  views?: ReactNode;
  /** The document's text, beneath the strip */
  children?: ReactNode;
}

export default function ChangeMark({
  tone,
  label,
  detail,
  actions,
  views,
  children,
}: ChangeMarkProps) {
  const labelId = useId();

  return (
    <Box className={classes.mark} data-tone={tone} role="group" aria-labelledby={labelId}>
      <Stack gap="xs" className={classes.strip} contentEditable={false} data-change-strip="">
        <Box className={classes.top}>
          <Stack gap={4} className={classes.words}>
            <Box id={labelId}>
              <BodyTextBold>{label}</BodyTextBold>
            </Box>
            {detail}
          </Stack>
          {actions && (
            <Group gap="xs" className={classes.actions}>
              {actions}
            </Group>
          )}
        </Box>
        {views}
      </Stack>
      {children && (
        <Stack gap="xs" className={classes.body}>
          {children}
        </Stack>
      )}
    </Box>
  );
}
