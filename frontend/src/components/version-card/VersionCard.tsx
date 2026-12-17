/**
 * VersionCard Component
 *
 * One change made since the person opened a record, shown after somebody
 * saved a newer version of it: a field of a form, or a part of a
 * document, changed by the person, by somebody else, or by both. Every
 * card a newer save brings up is one of these, so they all look the same.
 *
 * It is `BaseCard` with the info stripe down its left edge, a gentle note
 * of what to do, as `GuidanceNote` is, never an error. A bold title says
 * what the change is, such as "Changed by Joseph Okafor, 7 Dec 2026,
 * 14:20". The card is a group named by its title, so a screen reader
 * hears whose change it is. The card's contents come after, usually the
 * document's words in a `QuotedText`. Every card has contents: there is
 * no card with a title alone, so a deletion always shows what went.
 *
 * A card the person decides in is a `VersionChoice`, whose question is
 * the title.
 *
 * Inside the document editor (`inDocument`), the title can never be
 * typed into or selected with the document's text. `alignWithChoices` lines the contents up
 * with the boxes under a choice's options, so every grey box in a
 * document starts at the same place.
 *
 * @example
 * ```tsx
 * <VersionCard title="Changed by Joseph Okafor, 7 Dec 2026, 14:20" inDocument alignWithChoices>
 *   <QuotedText>
 *     <MarkdownView source={text} />
 *   </QuotedText>
 * </VersionCard>
 * ```
 */

import { Box } from "@mantine/core";
import { useId, type ReactNode } from "react";

import { BaseCard } from "@/components/base-card";
import { BodyTextBold } from "@/components/typography";
import classes from "./VersionCard.module.css";

export interface VersionCardProps {
  /** A bold title saying what the change is, which names the card */
  title?: ReactNode;
  /** The card's contents, such as the document's words in a `QuotedText` */
  children: ReactNode;
  /** Inside the document editor: the title is never part of the text */
  inDocument?: boolean;
  /** Line the contents up with the boxes under a choice's options */
  alignWithChoices?: boolean;
  /** For tests to find it */
  "data-testid"?: string;
}

export default function VersionCard({
  title,
  children,
  inDocument = false,
  alignWithChoices = false,
  "data-testid": testId,
}: VersionCardProps) {
  const titleId = useId();
  const hasWords = Boolean(title);

  return (
    <BaseCard
      stripe="info"
      className={classes.card}
      data-in-document={inDocument || undefined}
      role={title ? "group" : undefined}
      aria-labelledby={title ? titleId : undefined}
      data-testid={testId}
    >
      {hasWords && (
        <Box
          id={titleId}
          className={classes.words}
          contentEditable={inDocument ? false : undefined}
          data-version-card-words=""
        >
          <BodyTextBold>{title}</BodyTextBold>
        </Box>
      )}
      <Box
        className={classes.contents}
        data-after-words={hasWords || undefined}
        data-aligned={alignWithChoices || undefined}
      >
        {children}
      </Box>
    </BaseCard>
  );
}
