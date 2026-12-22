/**
 * HighlightAround
 *
 * The red highlight drawn round a live element in a made-up view, such as
 * the button to press, with an optional label above it. It is the same
 * card a screenshot step draws from the box the screenshot run recorded,
 * here fitted to the element it wraps. Pressing it hides it for ten
 * seconds. For Storybook only.
 *
 * @example
 * ```tsx
 * <HighlightAround label="Press this" inline>
 *   <PrimaryButton>Upload</PrimaryButton>
 * </HighlightAround>
 * ```
 */

import { Box } from "@mantine/core";
import type { ReactNode } from "react";
import { Highlight } from "@/components/highlight";

/** The whole of the wrapped element. */
const WHOLE = { x: 0, y: 0, width: 1, height: 1 };

type Props = {
  /** A few words above the card: "Press this" */
  label?: string;
  /** Hug an inline element, such as a button, rather than the full width */
  inline?: boolean;
  /** The element to point at */
  children: ReactNode;
};

export default function HighlightAround({ label, inline = false, children }: Props) {
  return (
    <Box pos="relative" display={inline ? "inline-block" : "block"}>
      {children}
      <Highlight box={WHOLE} label={label} />
    </Box>
  );
}
