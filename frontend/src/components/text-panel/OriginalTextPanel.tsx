/**
 * OriginalTextPanel Component
 *
 * The original of a text, read-only, in a filled `TextPanel` labelled
 * "Original text". It takes no label or variant of its own, so every
 * screen that compares two copies shows the original the same way.
 *
 * @example
 * ```tsx
 * <OriginalTextPanel>
 *   <MarkdownView>{stored}</MarkdownView>
 * </OriginalTextPanel>
 * ```
 */

import type { ReactNode } from "react";

import TextPanel from "./TextPanel";

export interface OriginalTextPanelProps {
  /** The original, shown read-only */
  children: ReactNode;
}

export default function OriginalTextPanel({ children }: OriginalTextPanelProps) {
  return (
    <TextPanel label="Original text" variant="filled">
      {children}
    </TextPanel>
  );
}
