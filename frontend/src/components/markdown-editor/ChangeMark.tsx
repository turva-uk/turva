/**
 * ChangeMark Component
 *
 * A stretch of a document marked as changed, after a save met a newer
 * version: a narrow bar down its left edge, and a short label above it
 * saying whose change it is. The label says it in words, so the bar's
 * colour is never the only sign (WCAG 2.2, use of colour).
 *
 * The atom the conflict parts are built on: `CarriedChangePart` for the
 * person's own change, and `TheirChangePart` for somebody else's.
 *
 * @example
 * ```tsx
 * <ChangeMark tone="theirs" label="Changed by Joseph Okafor">
 *   <MarkdownView source={text} />
 * </ChangeMark>
 * ```
 */

import { Box, Stack } from "@mantine/core";
import { useId, type ReactNode } from "react";

import { BodyTextBold } from "@/components/typography";
import classes from "./ChangeMark.module.css";

/** Whose change it is, which sets the bar's colour. */
export type ChangeTone = "mine" | "theirs" | "decided";

export interface ChangeMarkProps {
  /** Whose change it is: the person's own, somebody else's, or one already decided */
  tone: ChangeTone;
  /** The short label above the stretch, such as "Your change, carried over" */
  label: ReactNode;
  /** What the stretch holds */
  children?: ReactNode;
}

export default function ChangeMark({ tone, label, children }: ChangeMarkProps) {
  const labelId = useId();

  return (
    <Stack
      gap="xs"
      className={classes.mark}
      data-tone={tone}
      role="group"
      aria-labelledby={labelId}
    >
      {/* Not part of the text: the editor never writes it, and it cannot be typed into. */}
      <Box id={labelId} contentEditable={false} className={classes.label}>
        <BodyTextBold>{label}</BodyTextBold>
      </Box>
      {children}
    </Stack>
  );
}
