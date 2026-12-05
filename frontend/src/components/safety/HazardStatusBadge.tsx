/**
 * HazardStatusBadge Component
 *
 * Where a hazard stands, as a badge: open in the alert colour, closed in
 * the success colour, transferred in the neutral one. The hazards table
 * and the hazard's own page both use it, so a status looks the same
 * wherever it is read.
 *
 * Turva sends the status as a string. One it does not know is shown as it
 * came, in the neutral colour, rather than as a status it is not.
 *
 * @example
 * ```tsx
 * <HazardStatusBadge status={hazard.status} />
 * ```
 */

import { Badge } from "@mantine/core";

import { badgeColours, BADGE_VARIANT } from "@/components/badge/badgeColours";
import { isHazardStatus } from "@/lib/safety";

import { HAZARD_STATUS, hazardStatusLabel } from "./hazardStatus";

export interface HazardStatusBadgeProps {
  /** The hazard's status, as Turva sends it */
  status: string;
}

export default function HazardStatusBadge({ status }: HazardStatusBadgeProps) {
  const colour = isHazardStatus(status) ? HAZARD_STATUS[status].colour : badgeColours.neutral;

  return (
    <Badge color={colour.bg} c={colour.text} variant={BADGE_VARIANT}>
      {hazardStatusLabel(status)}
    </Badge>
  );
}
