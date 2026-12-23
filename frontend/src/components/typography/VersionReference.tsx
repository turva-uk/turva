/**
 * VersionReference Component
 *
 * A saved version's commit reference, as it reads in a sentence: its first
 * eight characters in the body font, with the full reference in a tooltip
 * on hover. Never in `<code>`, because a reference reads like the words
 * around it. Where the exact version is the evidence, as at sign-off, show
 * the full reference instead.
 *
 * @example
 * ```tsx
 * <BodyText>Version 3, reference <VersionReference reference={headSha} /></BodyText>
 * ```
 */

import AppTooltip from "@/components/tooltip/AppTooltip";
import BodyTextInline from "./BodyTextInline";

export interface VersionReferenceProps {
  /** The full commit reference of the saved version */
  reference: string;
}

export default function VersionReference({ reference }: VersionReferenceProps) {
  return (
    <AppTooltip label={`Saved version ${reference}`}>
      {/* The tooltip needs an element of its own to measure and listen to. */}
      <span>
        <BodyTextInline>{reference.slice(0, 8)}</BodyTextInline>
      </span>
    </AppTooltip>
  );
}
