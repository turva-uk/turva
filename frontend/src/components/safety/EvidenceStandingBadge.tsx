/**
 * EvidenceStandingBadge Component
 *
 * Where a member's evidence submission stands (ADR 0018), as a badge:
 * waiting in the warning colour, verified in the success one, returned in
 * the outstanding one and replaced in the neutral one. Only verified takes
 * the success colour, so evidence nobody has checked never looks as if
 * somebody has.
 *
 * Each label stays on one line, however narrow its column, as the
 * mitigation status badge's do.
 *
 * @example
 * ```tsx
 * <EvidenceStandingBadge standing={submission.standing} />
 * ```
 */

import { Badge } from "@mantine/core";

import {
  badgeColours,
  BADGE_VARIANT,
  type BadgeColourConfig,
} from "@/components/badge/badgeColours";
import type { EvidenceStanding } from "@/lib/safety";

const STANDING: Record<EvidenceStanding, { label: string; colour: BadgeColourConfig }> = {
  waiting: { label: "Waiting", colour: badgeColours.warning },
  verified: { label: "Verified", colour: badgeColours.success },
  returned: { label: "Returned", colour: badgeColours.outstanding },
  replaced: { label: "Replaced", colour: badgeColours.neutral },
};

/** Keeps a label on one line, with the badge as wide as the label. */
const ONE_LINE = {
  root: { minWidth: "max-content", maxWidth: "none" },
  label: { whiteSpace: "nowrap", overflowWrap: "normal" },
} as const;

export interface EvidenceStandingBadgeProps {
  /** Where the submission stands, as Turva sends it */
  standing: EvidenceStanding;
}

export default function EvidenceStandingBadge({ standing }: EvidenceStandingBadgeProps) {
  const { label, colour } = STANDING[standing];

  return (
    <Badge color={colour.bg} c={colour.text} variant={BADGE_VARIANT} styles={ONE_LINE}>
      {label}
    </Badge>
  );
}
