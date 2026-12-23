/**
 * UnavailableBadge Component
 *
 * Marks a safety file in the list whose team cannot be read from Git, so
 * nobody's access to it can be checked and it cannot be opened. Shown only
 * to current CSOs in its organisation, beside its name.
 *
 * @example
 * ```tsx
 * {isUnavailable(file) && <UnavailableBadge />}
 * ```
 */

import { Badge } from "@mantine/core";
import { badgeColours, BADGE_VARIANT } from "@/components/badge/badgeColours";
import AppTooltip from "@/components/tooltip/AppTooltip";

export default function UnavailableBadge() {
  return (
    <AppTooltip label="This safety file cannot be read, so it cannot be opened. Ask an administrator to inspect its repository.">
      <Badge
        color={badgeColours.outstanding.bg}
        c={badgeColours.outstanding.text}
        variant={BADGE_VARIANT}
        tt="none"
      >
        Unavailable
      </Badge>
    </AppTooltip>
  );
}
