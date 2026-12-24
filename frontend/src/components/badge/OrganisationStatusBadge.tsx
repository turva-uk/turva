/**
 * OrganisationStatusBadge Component
 *
 * Shows whether an organisation is activated, in the operator's
 * organisations table: "Active" once its first administrator has
 * joined, and `NotActivatedBadge` until then. Only the operator sees one.
 *
 * @example
 * ```tsx
 * <OrganisationStatusBadge activated={organisation.activated} />
 * ```
 */

import { Badge } from "@mantine/core";
import { badgeColours, BADGE_VARIANT } from "@/components/badge/badgeColours";
import NotActivatedBadge from "@/components/badge/NotActivatedBadge";
import AppTooltip from "@/components/tooltip/AppTooltip";

type Props = {
  /** Whether the organisation's first administrator has joined */
  activated: boolean;
};

export default function OrganisationStatusBadge({ activated }: Props) {
  if (!activated) {
    return <NotActivatedBadge />;
  }

  return (
    <AppTooltip label="Its first administrator has accepted their invitation.">
      <Badge
        color={badgeColours.success.bg}
        c={badgeColours.success.text}
        variant={BADGE_VARIANT}
        tt="none"
      >
        Active
      </Badge>
    </AppTooltip>
  );
}
