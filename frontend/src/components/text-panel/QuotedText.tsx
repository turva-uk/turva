/**
 * QuotedText Component
 *
 * The document's own words, quoted exactly, in a grey box, so they stand
 * apart from Turva's words round them. A version card shows each version
 * of a field or a part of a document in one: the text a choice would
 * keep, or what somebody else changed. It has no label of its own: the
 * option or title above it says whose text it is.
 *
 * It holds the text as it is given: a form field's lines as typed, or a
 * `MarkdownView` for a part of a document. `TextPanel` is the larger,
 * labelled box for one copy of a text beside another.
 *
 * @example
 * ```tsx
 * <QuotedText>
 *   <MarkdownView source={text} />
 * </QuotedText>
 * ```
 */

import { Box } from "@mantine/core";
import type { ReactNode } from "react";

import classes from "./QuotedText.module.css";

export interface QuotedTextProps {
  /** The document's words, exactly as they are */
  children: ReactNode;
}

export default function QuotedText({ children }: QuotedTextProps) {
  return (
    <Box className={classes.quoted} data-testid="quoted-text">
      {children}
    </Box>
  );
}
