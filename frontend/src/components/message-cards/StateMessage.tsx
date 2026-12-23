/**
 * State Message Component
 *
 * Displays informational messages for different application states.
 * Uses BaseCard with a background colour - border is automatically
 * removed, text set to white.
 *
 * **It is drawn only through `PageStateMessage`**, from
 * `@/components/page-message`, which shows it directly under the page's
 * title wherever it is written. ESLint refuses this file anywhere else.
 *
 * All content is passed via props - icon, title, description, and colour.
 * The colour prop is constrained to the design system's StatusColourName.
 *
 * **Never put a link in it.** A link's colour cannot be read on the card's
 * coloured background. Name the thing in plain text, such as "HAZ-003",
 * and put any link on the page around the card.
 *
 * It has no live role unless given one. `PageStateMessage` puts a role
 * round the card and its recovery link instead, unnamed, so a screen
 * reader reads the whole message. Given a role here, the card is named by
 * its title.
 */

import type { ReactElement, ReactNode } from "react";
import { Box, Group, Stack } from "@mantine/core";
import Icon from "@/components/icons";
import BaseCard from "@/components/base-card/BaseCard";
import { BodyTextInline, Heading } from "@/components/typography";
import {
  statusColours,
  statusTextColour,
  type StatusColourName,
} from "@/styles/semanticColours";
import type { MessageRole } from "./messageRole";

export interface StateMessageProps {
  /** Tabler icon element to display */
  icon: ReactElement;
  /** Bold title text */
  title: string;
  /** Body text or JSX content, such as a list. Never a link. */
  description: ReactNode;
  /** Status colour name from the design system (defaults to "info") */
  colour?: StatusColourName;
  /**
   * Anything beneath the description, such as a reference code or
   * buttons. `ErrorState` puts its recovery actions here, which is what
   * lets it be this card rather than a copy of it.
   */
  children?: ReactNode;
  /** A live role, for a failure or anything else that appears while somebody is working */
  role?: MessageRole;
}

/**
 * State Message
 *
 * Renders a coloured card with an icon, title, and description.
 * Used for empty states, informational messages, and error feedback.
 */
export default function StateMessage({
  icon,
  title,
  description,
  colour = "info",
  children,
  role,
}: StateMessageProps) {
  // The palette has always carried a `text` value per colour; this
  // component hardcoded white and so quietly disagreed with it for
  // `neutral`, which asks for dark. It matters now because `update` is
  // a pale wash: white on it is unreadable rather than merely off-key.
  const textColour = statusTextColour(colour);

  return (
    <BaseCard
      bg={statusColours[colour].bg}
      c={textColour}
      data-testid="state-message"
      role={role}
      aria-label={role === undefined ? undefined : title}
    >
      <Group gap="md" wrap="nowrap" align="flex-start">
        <Box style={{ flexShrink: 0, color: textColour }}>
          <Icon icon={icon} size="lg" />
        </Box>
        <Stack gap={4}>
          <Heading c={textColour}>{title}</Heading>
          <BodyTextInline c={textColour}>{description}</BodyTextInline>
          {children}
        </Stack>
      </Group>
    </BaseCard>
  );
}
