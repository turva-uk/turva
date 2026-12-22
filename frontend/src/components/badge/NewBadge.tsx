/**
 * NewBadge Component
 *
 * Marks something the signed-in person has not opened yet, such as a
 * mitigation newly delegated to them in their inbox. It reads "New", so
 * the word carries the meaning, not the colour. Filled in the badge
 * palette's info colour, the brand purple, which the palette keeps for
 * unread things.
 *
 * @example
 * ```tsx
 * <NewBadge />
 * ```
 */

import { Badge } from "@mantine/core";
import { badgeColours, BADGE_VARIANT } from "./badgeColours";
import BadgeSkeleton from "./BadgeSkeleton";

interface NewBadgeProps {
  /** Show loading skeleton instead of badge */
  isLoading?: boolean;
}

export default function NewBadge({ isLoading = false }: NewBadgeProps) {
  if (isLoading) {
    return <BadgeSkeleton />;
  }

  return (
    // A span, so it can sit inside a line of text or a button.
    <Badge
      component="span"
      variant={BADGE_VARIANT}
      color={badgeColours.info.bg}
      c={badgeColours.info.text}
    >
      New
    </Badge>
  );
}
