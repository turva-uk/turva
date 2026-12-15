/**
 * GuidanceNote Component
 *
 * Standing guidance a person should read, such as "Appointment is not
 * professional verification" on an organisation's page. A plain card
 * with a thin stripe in its status colour down the left edge, a small
 * icon, a bold title and the text in the page's own colours.
 *
 * The stripe and the icon take the status colour's `fg`, never its `bg`.
 * `bg` is a dark fill made to sit behind white text, and it is below the
 * 3:1 a graphic needs on the dark card; `fg` changes with the colour
 * scheme, so it shows in both.
 *
 * It can carry outline buttons: a link for a nudge such as "check your
 * profile", where the note says why and the button goes there, or actions
 * run on the page, such as "Unlock to edit". They stay outline buttons so
 * the page's own main action keeps the filled one, and stand as tall as
 * every other button.
 *
 * Quieter than `StateMessage` on purpose. `StateMessage` fills the card
 * with colour, which says something has gone wrong; use it for an error,
 * a failed save or an empty state. Use this for guidance that is always
 * there, so the page does not open looking like a warning.
 *
 * It has no live role unless given one. Pass `role="alert"` for a note
 * that appears while somebody is working, such as a draft turning
 * read-only, so a screen reader breaks in to read it. Standing guidance,
 * there as the page opens, takes none: it would interrupt every visit.
 * With a role, the note is named by its title.
 *
 * @example
 * ```tsx
 * <GuidanceNote
 *   icon={<IconAlertTriangle />}
 *   colour="warning"
 *   title="Appointment is not professional verification"
 *   description="Check competence through your organisation's own governance."
 * />
 *
 * <GuidanceNote
 *   icon={<IconUser />}
 *   title="Recorded in your name: Dr Anita Patel"
 *   description="Check your profile and CSO declaration are right."
 *   action={{ label: "Check your profile", to: "/settings/profile" }}
 * />
 * ```
 */

import { isValidElement, type ReactElement, type ReactNode } from "react";
import { Box, Button, Group, Stack } from "@mantine/core";
import { Link } from "react-router";

import BaseCard from "@/components/base-card/BaseCard";
import Icon from "@/components/icons";
import { BodyTextBold, BodyTextInline } from "@/components/typography";
import { statusColours, type StatusColourName } from "@/styles/semanticColours";
import classes from "./GuidanceNote.module.css";
import type { MessageRole } from "./messageRole";

/** A button beneath the note, drawn as an outline button: a link within the app, or an action run here. */
export type GuidanceNoteAction =
  | {
      /** The button's words, such as "Check your profile" */
      label: string;
      /** Where the button goes, within the app */
      to: string;
    }
  | {
      /** The button's words, such as "Unlock to edit" */
      label: string;
      /** What the button does */
      onClick: () => void;
    };

export interface GuidanceNoteProps {
  /** Tabler icon element, drawn small in the status colour, and hidden from screen readers, as the title says what it means */
  icon: ReactElement;
  /** The guidance in a few words */
  title: string;
  /**
   * The guidance itself: text, or a list of points, which is shown as a block.
   * Left out when the title says it all.
   */
  description?: ReactNode;
  /** Status colour for the stripe and the icon, drawn in its `fg` (defaults to "info") */
  colour?: StatusColourName;
  /**
   * Optional buttons beneath the text: a nudge to go and check something,
   * or the actions the note offers. One, or several side by side.
   */
  action?: GuidanceNoteAction | readonly GuidanceNoteAction[];
  /**
   * A live role, for a note that appears while somebody is working.
   * Left out for standing guidance, which is there as the page opens.
   */
  role?: MessageRole;
}

export default function GuidanceNote({
  icon,
  title,
  description,
  colour = "info",
  action,
  role,
}: GuidanceNoteProps) {
  const stripe = statusColours[colour].fg;
  const actions: readonly GuidanceNoteAction[] =
    action === undefined ? [] : "label" in action ? [action] : action;

  return (
    <BaseCard
      className={classes.note}
      __vars={{ "--guidance-note-stripe": stripe }}
      data-testid="guidance-note"
      role={role}
      aria-label={role === undefined ? undefined : title}
    >
      <Group gap="sm" wrap="nowrap" align="flex-start">
        <Box className={classes.icon} c={stripe} aria-hidden data-testid="guidance-note-icon">
          <Icon icon={icon} size="md" />
        </Box>
        <Stack gap={4}>
          <BodyTextBold>{title}</BodyTextBold>
          {/* A list or other block is shown as it is: it cannot sit inside a line of text. */}
          {description === undefined ? null : isValidElement(description) ? (
            description
          ) : (
            <BodyTextInline>{description}</BodyTextInline>
          )}
          {actions.length > 0 && (
            <Group mt="xs" gap="xs">
              {actions.map((each) =>
                "to" in each ? (
                  <Button
                    key={each.label}
                    component={Link}
                    to={each.to}
                    variant="outline"
                    size="md"
                    classNames={{ root: classes.action, label: classes.actionLabel }}
                  >
                    {each.label}
                  </Button>
                ) : (
                  <Button
                    key={each.label}
                    onClick={each.onClick}
                    variant="outline"
                    size="md"
                    classNames={{ root: classes.action, label: classes.actionLabel }}
                  >
                    {each.label}
                  </Button>
                ),
              )}
            </Group>
          )}
        </Stack>
      </Group>
    </BaseCard>
  );
}
