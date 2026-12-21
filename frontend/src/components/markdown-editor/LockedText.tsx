/**
 * LockedText Component
 *
 * A part Turva cannot edit the formatting of safely: Turva's note, then
 * the part in a grey box of its own, so Turva's words and the document's
 * never run together. The note sits over the box as a field's label sits
 * over its field.
 *
 * The part shows its source, as it is in the file, never drawn as the
 * site draws it: a person must never see drawn anything they cannot make
 * in the editor. `PartSource` shows it.
 *
 * The locked part in the document draws it under its heading, and a card
 * draws it for a version holding such a part, so the part reads the same
 * in both. The caller puts the source inside the box, so a card can strike
 * a deleted part's text through and leave Turva's note as it is.
 *
 * @example
 * ```tsx
 * <LockedText note={LOCKED_NOTE}>
 *   <PartSource text={block.text} />
 * </LockedText>
 * ```
 */

import { Box } from "@mantine/core";
import type { ReactNode } from "react";

import { BodyText } from "@/components/typography";
import classes from "./LockedPart.module.css";

/** Turva's note over a locked part's text. */
export const LOCKED_NOTE = "Turva cannot edit the formatting of the text below safely.";

export interface LockedTextProps {
  /** Turva's note, such as `LOCKED_NOTE` */
  note: string;
  /** The part's source, in a `PartSource` */
  children: ReactNode;
}

export interface PartSourceProps {
  /** The part's text, as it is in the file */
  text: string;
}

/**
 * A part's source, as it is in the file, line for line, in the code font
 * at the size of the words round it. Document source keeps `<code>`.
 */
export function PartSource({ text }: PartSourceProps) {
  return (
    <Box className={classes.source} data-testid="part-source">
      <pre className={classes.lines}>
        <code>{text}</code>
      </pre>
    </Box>
  );
}

export default function LockedText({ note, children }: LockedTextProps) {
  return (
    <Box className={classes.labelled}>
      <Box className={classes.words} data-testid="locked-part-note">
        <BodyText>{note}</BodyText>
      </Box>
      <Box className={classes.text} data-testid="locked-text">
        {children}
      </Box>
    </Box>
  );
}
