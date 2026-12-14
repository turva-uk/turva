/**
 * NdaBadge Component
 *
 * Marks a safety file held under a non-disclosure agreement (NDA), so it is
 * never shared (ADR 0011). Shown beside the file's title and in the safety
 * files list, only while the file's NDA setting is on.
 *
 * @example
 * ```tsx
 * {file.under_nda && <NdaBadge />}
 * ```
 */

import { Badge } from "@mantine/core";
import { badgeColours, BADGE_VARIANT } from "@/components/badge/badgeColours";

export default function NdaBadge() {
  return (
    <Badge
      color={badgeColours.warning.bg}
      c={badgeColours.warning.text}
      variant={BADGE_VARIANT}
      tt="none"
      title="This safety file is under a non-disclosure agreement, so Turva never makes it public."
    >
      Under NDA: not shareable
    </Badge>
  );
}
