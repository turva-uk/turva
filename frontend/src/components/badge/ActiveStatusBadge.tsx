/**
 * ActiveStatus Badge Component
 *
 * Displays the active/inactive status of a resource (a user, a safety file and so on)
 * with appropriate colour coding and sizing.
 */

import { Badge } from "@mantine/core";
import {
  badgeColours,
  BADGE_VARIANT,
  type BadgeColour,
  type BadgeColourConfig,
} from "./badgeColours";
import BadgeSkeleton from "./BadgeSkeleton";

type Props = {
  /** Whether the resource is active */
  active: boolean;
  /** Show loading skeleton instead of badge */
  isLoading?: boolean;
  /** What an inactive one is called where "Inactive" is not the word: a
   * site is "Deactivated" */
  inactiveLabel?: string;
  /** The inactive one's colour where pink would say something is wrong: a
   * delegation ended because its member was named a CSO is neutral */
  inactiveColour?: BadgeColour;
};

const STATUS_CONFIG: Record<
  "active" | "inactive",
  { label: string; colour: BadgeColourConfig }
> = {
  active: { label: "Active", colour: badgeColours.success },
  inactive: { label: "Inactive", colour: badgeColours.outstanding },
};

export default function ActiveStatusBadge({
  active,
  isLoading = false,
  inactiveLabel,
  inactiveColour,
}: Props) {
  if (isLoading) {
    return <BadgeSkeleton />;
  }

  const { label: named, colour: usual } = STATUS_CONFIG[active ? "active" : "inactive"];
  const label = !active && inactiveLabel ? inactiveLabel : named;
  const colour = !active && inactiveColour ? badgeColours[inactiveColour] : usual;

  // The theme lets a badge label break anywhere, so a long one never widens
  // a narrow page. In a table that let a column squeeze "Left organisation"
  // down to "ORGANISATIO N"; these labels are short words, so they wrap
  // only between them.
  return (
    <Badge
      color={colour.bg}
      c={colour.text}
      variant={BADGE_VARIANT}
      styles={{ label: { overflowWrap: "normal" } }}
    >
      {label}
    </Badge>
  );
}
