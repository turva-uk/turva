/**
 * NotActivatedBadge Component
 *
 * Marks an organisation the operator added whose first administrator has
 * not joined yet, in the alert red. Only the operator sees one: in the
 * organisations list and beside the organisation's name on its page.
 *
 * @example
 * ```tsx
 * {!organisation.activated && <NotActivatedBadge />}
 * ```
 */

import { Badge } from "@mantine/core";
import { badgeColours, BADGE_VARIANT } from "@/components/badge/badgeColours";
import AppTooltip from "@/components/tooltip/AppTooltip";

export default function NotActivatedBadge() {
  return (
    <AppTooltip label="Its first administrator has not accepted their invitation yet.">
      <Badge
        color={badgeColours.alert.bg}
        c={badgeColours.alert.text}
        variant={BADGE_VARIANT}
        tt="none"
      >
        Not activated
      </Badge>
    </AppTooltip>
  );
}
