/**
 * State Message Component
 *
 * Displays informational messages for different application states.
 * Uses BaseCard with a background colour - border is automatically
 * removed, text set to white.
 *
 * All content is passed via props - icon, title, description, and colour.
 * The colour prop is constrained to the design system's StatusColourName.
 *
 * **Never put a link in it.** A link's colour cannot be read on the card's
 * coloured background. Name the thing in plain text, such as "HAZ-003",
 * and put any link on the page around the card.
 *
 * It has no live role unless given one. Pass `role="alert"` for a failure,
 * such as a list that could not be read, so a screen reader breaks in to
 * read it. With a role, the card is named by its title.
 *
 * `focusOnShow` moves focus and the page to the card as it appears, for
 * news a person caused that shows far from where they acted, such as a
 * save confirmed at the top of a long page after the form they used was
 * rebuilt. It needs a role, so the focused card has a name to read.
 */

import { useEffect, useRef, type ReactElement, type ReactNode } from "react";
import { Box, Group, Stack } from "@mantine/core";
import { useReducedMotion } from "@mantine/hooks";
import Icon from "@/components/icons";
import BaseCard from "@/components/base-card/BaseCard";
import { BodyTextInline, Heading } from "@/components/typography";
import {
  statusColours,
  statusTextColour,
  type StatusColourName,
} from "@/styles/semanticColours";
import type { MessageRole } from "./messageRole";
import classes from "./StateMessage.module.css";

interface StateMessageContent {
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
}

/**
 * A card that takes focus must have a role, which is what names it by its
 * title: focus on an unnamed box reads nothing useful.
 */
export type StateMessageProps = StateMessageContent &
  (
    | {
        /** A live role, for a failure or anything else that appears while somebody is working */
        role?: MessageRole;
        focusOnShow?: false;
      }
    | {
        role: MessageRole;
        /**
         * Focus the card and scroll it to the top of the view as it
         * appears. It happens once, on mount: give each new message a new
         * `key` to move to it again.
         */
        focusOnShow: true;
      }
  );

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
  focusOnShow = false,
}: StateMessageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  // Read when the scroll happens, not as a dependency: Mantine settles the
  // preference just after mount, which must not focus the card a second time.
  const reducedMotion = useRef(prefersReducedMotion);
  useEffect(() => {
    reducedMotion.current = prefersReducedMotion;
  }, [prefersReducedMotion]);

  // The palette has always carried a `text` value per colour; this
  // component hardcoded white and so quietly disagreed with it for
  // `neutral`, which asks for dark. It matters now because `update` is
  // a pale wash: white on it is unreadable rather than merely off-key.
  const textColour = statusTextColour(colour);

  // Focus at once, as the card appears, so nothing else is focused in
  // between; the scroll waits for the layout to settle. Once, so a
  // re-render never pulls somebody back after they have moved on.
  useEffect(() => {
    if (!focusOnShow) return;

    ref.current?.focus({ preventScroll: true });
    const id = requestAnimationFrame(() => {
      ref.current?.scrollIntoView({
        behavior: reducedMotion.current ? "instant" : "smooth",
        block: "start",
      });
    });

    return () => cancelAnimationFrame(id);
  }, [focusOnShow]);

  return (
    <BaseCard
      ref={ref}
      bg={statusColours[colour].bg}
      c={textColour}
      data-testid="state-message"
      role={role}
      aria-label={role === undefined ? undefined : title}
      tabIndex={focusOnShow ? -1 : undefined}
      className={focusOnShow ? classes.focusOnShow : undefined}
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
