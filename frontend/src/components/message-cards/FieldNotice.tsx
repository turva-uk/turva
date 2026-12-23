/**
 * FieldNotice Component
 *
 * Something a person should know about one field, or one part of a page,
 * that is important but not an error: for example, that characters nobody
 * can see were taken out of what they pasted. A `BaseCard` in the gentle
 * `notice` wash, with a small icon, a bold title and the explanation
 * beneath, kept beside the part it is about.
 *
 * Smaller than `PageStateMessage`, whose fill and heading are for a whole
 * page's state, and louder than `StatusLine`, which is text alone. Its
 * title is bold text, not a heading, so it adds nothing to the page's
 * outline. An error is never a notice: it uses `ErrorMessage` beside the
 * field, or `FormStatus` below the page's title.
 *
 * It is a status, so a screen reader announces it when it appears.
 *
 * @example
 * ```tsx
 * <FieldNotice
 *   title="Pasted with hidden characters taken out"
 *   description="A zero-width space, which cannot be seen, was taken out of what you pasted. Nothing you can see has changed."
 * />
 * ```
 */
import { Group, Stack } from "@mantine/core";
import type { ReactNode } from "react";
import BaseCard from "@/components/base-card/BaseCard";
import Icon from "@/components/icons";
import { IconAlertCircle } from "@/components/icons/appIcons";
import { BodyText, BodyTextBold } from "@/components/typography";
import { statusColours, statusTextColour } from "@/styles/semanticColours";
import classes from "./FieldNotice.module.css";

export interface FieldNoticeProps {
  /** What happened, in a few words */
  title: string;
  /** Why it matters, or what to do next */
  description?: ReactNode;
}

export default function FieldNotice({ title, description }: FieldNoticeProps) {
  // The foundation text colour, the title's: the wash changes with the
  // colour scheme, so that text reads on it in both. Set on the card, its
  // text and its icon, since a coloured card would otherwise make it white.
  const text = statusTextColour("notice");

  return (
    <BaseCard bg={statusColours.notice.bg} c={text} role="status" data-testid="field-notice">
      <Group gap="sm" wrap="nowrap" align="flex-start">
        <span className={classes.icon}>
          <Icon icon={<IconAlertCircle />} size="md" />
        </span>
        <Stack gap={4}>
          <BodyTextBold c={text}>{title}</BodyTextBold>
          {description && <BodyText c={text}>{description}</BodyText>}
        </Stack>
      </Group>
    </BaseCard>
  );
}
