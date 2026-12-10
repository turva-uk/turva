/**
 * HazardScores Component
 *
 * One of a hazard's own assessments, initial or residual, as a card: its
 * severity and likelihood each as a badge, with the score's words from
 * `hazard-options/` beside it when they are given, then the risk level the
 * server derived from them (TH-008). It uses the same list of badges as
 * the supplier's scores on a supplier row's page, so a CSO reads scores
 * the same way wherever they meet them.
 *
 * An assessment not made yet keeps the same three lines, each with a
 * "Not scored" badge in the score badges' purple, never a risk level's
 * green, amber or red, so it cannot be read as a low risk. "Not yet assessed"
 * follows in plain text, saying when to score it (SAFETY.md, TH-001).
 *
 * @example
 * ```tsx
 * <HazardScores title="Initial hazard scores" assessment={hazard.initial} options={options} />
 * ```
 */

import { Badge, Group, Stack } from "@mantine/core";

import { badgeColours, BADGE_VARIANT } from "@/components/badge/badgeColours";
import BaseCard from "@/components/base-card/BaseCard";
import { BodyText, Heading } from "@/components/typography";
import type { Assessment, HazardOptions } from "@/lib/safety";

import { ScoreBadge, ScoreList, ScoreRow } from "./ExtractionItem";
import RiskScoreBadge from "./RiskScoreBadge";

export interface HazardScoresProps {
  /** The card's heading, such as "Initial hazard scores" */
  title: string;
  /** The assessment, with the level the server derived, or null when not yet assessed */
  assessment: Assessment | null;
  /** The scores' words, from `hazard-options/`. Without them, each score is its number alone. */
  options?: HazardOptions;
}

/** "Major" for a severity of 4 whose option reads "4 - Major", or null with no words for it. */
function wordsFor(
  score: number,
  choices: { value: string; label: string }[] | undefined,
): string | null {
  const label = choices?.find((choice) => choice.value === String(score))?.label;
  if (!label) return null;

  // The badge already shows the number, so only the words follow it.
  const words = label.replace(new RegExp(`^${score}\\s*-\\s*`), "").trim();

  return words || null;
}

/** One score as its badge, with its words beside it when there are any. */
function Score({ score, words }: { score: number; words: string | null }) {
  return (
    <Group gap="xs" wrap="nowrap" align="center">
      <ScoreBadge>{String(score)}</ScoreBadge>
      {words && <BodyText>{words}</BodyText>}
    </Group>
  );
}

/**
 * A score not given yet, in the score badges' purple. Never a risk level's
 * colour, so it cannot read as a level, and never the neutral yellow,
 * which sits too close to the amber of level 3. The hazard form shows it
 * too, for a risk with no scores chosen.
 */
export function NotScoredBadge() {
  return (
    <Badge
      color={badgeColours.info.bg}
      c={badgeColours.info.text}
      variant={BADGE_VARIANT}
      tt="none"
    >
      Not scored
    </Badge>
  );
}

export default function HazardScores({ title, assessment, options }: HazardScoresProps) {
  return (
    <BaseCard role="group" aria-label={title}>
      <Stack gap="sm">
        <Heading>{title}</Heading>
        <ScoreList>
          <ScoreRow label="Severity:" testId="hazard-score-severity">
            {assessment === null ? (
              <NotScoredBadge />
            ) : (
              <Score
                score={assessment.severity}
                words={wordsFor(assessment.severity, options?.severity)}
              />
            )}
          </ScoreRow>
          <ScoreRow label="Likelihood:" testId="hazard-score-likelihood">
            {assessment === null ? (
              <NotScoredBadge />
            ) : (
              <Score
                score={assessment.likelihood}
                words={wordsFor(assessment.likelihood, options?.likelihood)}
              />
            )}
          </ScoreRow>
          <ScoreRow label="Risk:" testId="hazard-score-risk">
            {assessment === null ? (
              <NotScoredBadge />
            ) : (
              <RiskScoreBadge assessment={assessment} />
            )}
          </ScoreRow>
        </ScoreList>
        {assessment === null && (
          <BodyText>
            Not yet assessed. Score it once this hazard&apos;s mitigations are in place, and
            before it is closed or transferred.
          </BodyText>
        )}
      </Stack>
    </BaseCard>
  );
}
