/**
 * BodyTextInline Component
 *
 * Inline (`<span>`) variant of body text for use within other text blocks
 * or table cells. Preserves whitespace with `pre-wrap`.
 */

import { Text } from "@mantine/core";
import type { MantineColor } from "@mantine/core";
import type { ReactNode } from "react";
import { typographyTokens } from "@/theme";

export interface BodyTextInlineProps {
  /** Content to render inline */
  children: ReactNode;
  /** Optional colour override */
  c?: MantineColor;
  /**
   * Emphasises a word or two inside a sentence. Defaults to false.
   *
   * `BodyTextBold` renders a block, so it cannot carry a name in the
   * middle of a line without breaking the sentence around it.
   */
  bold?: boolean;
  /**
   * Heavier than bold, for a whole line still waiting on someone, such as
   * an inbox row to do. Defaults to false. Wins over `bold`.
   */
  heavy?: boolean;
}

/**
 * Renders inline body text as a `<span>` element.
 *
 * @param props - Component props
 * @returns Inline text span
 */
export default function BodyTextInline({
  children,
  c,
  bold = false,
  heavy = false,
}: BodyTextInlineProps) {
  const { fontWeights } = typographyTokens;
  const weight = heavy ? fontWeights.heavy : bold ? fontWeights.bold : fontWeights.body;

  return (
    <Text component="span" size="md" fw={weight} c={c} style={{ whiteSpace: "pre-wrap" }}>
      {children}
    </Text>
  );
}
