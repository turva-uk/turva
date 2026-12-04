/**
 * The words and badge colour for each hazard status, shared by
 * `HazardStatusBadge` and the hazards table's filter.
 */

import { badgeColours, type BadgeColourConfig } from "@/components/badge/badgeColours";
import { isHazardStatus, type HazardStatus } from "@/lib/safety";

export const HAZARD_STATUS: Record<HazardStatus, { label: string; colour: BadgeColourConfig }> =
  {
    open: { label: "Open", colour: badgeColours.alert },
    transferred: { label: "Transferred", colour: badgeColours.neutral },
    closed: { label: "Closed", colour: badgeColours.success },
  };

/** Each known status's words, in the order the statuses are listed. */
export const HAZARD_STATUS_LABELS = Object.values(HAZARD_STATUS).map((status) => status.label);

/** A status's words: "Open" for `open`, or an unknown status as it came. */
export function hazardStatusLabel(status: string): string {
  return isHazardStatus(status) ? HAZARD_STATUS[status].label : status;
}
