/**
 * MitigationStatusBadge Component
 *
 * Where a mitigation stands, as a badge: proposed in the warning colour,
 * implemented in the info one, verified in the success one and withdrawn
 * in the neutral one. Only verified takes the success colour, so a
 * control that is in place but not verified never looks as if it is.
 *
 * Turva sends the status as a string. One it does not know is shown as it
 * came, in the neutral colour, rather than as a status it is not.
 *
 * Each status Turva knows stays on one line, however narrow its column, so
 * "IMPLEMENTED" never loses its last letter to a second line. One it does
 * not know may be any length, so it can wrap, as other badges do.
 *
 * @example
 * ```tsx
 * <MitigationStatusBadge status={mitigation.status} />
 * ```
 */

import { Badge } from "@mantine/core";

import {
  badgeColours,
  BADGE_VARIANT,
  type BadgeColourConfig,
} from "@/components/badge/badgeColours";
import { isMitigationStatus, type MitigationStatus } from "@/lib/safety";

const MITIGATION_STATUS: Record<
  MitigationStatus,
  { label: string; colour: BadgeColourConfig }
> = {
  proposed: { label: "Proposed", colour: badgeColours.warning },
  implemented: { label: "Implemented", colour: badgeColours.info },
  verified: { label: "Verified", colour: badgeColours.success },
  withdrawn: { label: "Withdrawn", colour: badgeColours.neutral },
};

/** Keeps a label on one line, with the badge as wide as the label. */
const ONE_LINE = {
  root: { minWidth: "max-content", maxWidth: "none" },
  label: { whiteSpace: "nowrap", overflowWrap: "normal" },
} as const;

export interface MitigationStatusBadgeProps {
  /** The mitigation's status, as Turva sends it */
  status: string;
}

export default function MitigationStatusBadge({ status }: MitigationStatusBadgeProps) {
  const known = isMitigationStatus(status);
  const { label, colour } = known
    ? MITIGATION_STATUS[status]
    : { label: status, colour: badgeColours.neutral };

  return (
    <Badge
      color={colour.bg}
      c={colour.text}
      variant={BADGE_VARIANT}
      styles={known ? ONE_LINE : undefined}
    >
      {label}
    </Badge>
  );
}
