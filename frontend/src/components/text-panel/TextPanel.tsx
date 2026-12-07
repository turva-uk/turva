/**
 * TextPanel Component
 *
 * A labelled box for one copy of a text, such as the original of a part of
 * a safety document beside the copy being edited. The label sits at the
 * top, aligned right, and comes first in reading order, so a screen reader
 * meets it before the text. The box is a group named by its label, so a
 * screen reader says "Original text, group" as it enters.
 *
 * Two variants, and nothing else: `filled` is a pale grey with no border,
 * for a copy that is only read; `outlined` is a light border with no
 * background, for the copy being edited. Neither carries a status colour,
 * because neither says that anything has gone wrong. The label is what
 * tells two panels apart, so the border needs no particular contrast.
 *
 * Use `OriginalTextPanel` and `EditedTextPanel` rather than this, so every
 * screen shows the pair the same way. `TextPanel.mdx` says when to use which.
 *
 * @example
 * ```tsx
 * <TextPanel label="Original text" variant="filled">
 *   <MarkdownView>{stored}</MarkdownView>
 * </TextPanel>
 * ```
 */

import { Box, Stack } from "@mantine/core";
import { useId, type ReactNode } from "react";

import { BodyTextBold } from "@/components/typography";
import classes from "./TextPanel.module.css";

export type TextPanelVariant = "filled" | "outlined";

export interface TextPanelProps {
  /** What the copy is, such as "Original text": shown, and read out as the group's name */
  label: string;
  /** `filled` for a copy that is only read, `outlined` for the copy being edited */
  variant: TextPanelVariant;
  /** The copy itself */
  children: ReactNode;
}

export default function TextPanel({ label, variant, children }: TextPanelProps) {
  const labelId = useId();

  return (
    <Box
      role="group"
      aria-labelledby={labelId}
      className={classes.panel}
      data-variant={variant}
      data-testid="text-panel"
    >
      <Stack gap="sm">
        {/* Never typed into, even round an editor's own content. */}
        <Box id={labelId} contentEditable={false}>
          <BodyTextBold justify="right">{label}</BodyTextBold>
        </Box>
        <Box>{children}</Box>
      </Stack>
    </Box>
  );
}
