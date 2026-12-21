/**
 * RiskScoreBadge Component
 *
 * A derived risk level: the level's number in a coloured badge with its
 * words beside it, such as "4 Mandatory elimination", never the colour
 * alone.
 *
 * The level is derived from severity and likelihood by Turva's matrix,
 * on the server, and arrives in the assessment; this component never
 * works it out (TH-008).
 *
 * Each level has its own colour, from the set the deployment chose with
 * `RISK_COLOURS`: a colour-blind friendly set by default, or the exact NHS
 * set. No level carries a border.
 *
 * @example
 * ```tsx
 * <RiskScoreBadge assessment={hazard.residual} />
 * <RiskScoreBadge assessment={hazard.residual} withScores />
 * ```
 *
 * `withScores` puts the severity and likelihood in front, as "S4 L3", so a
 * reader sees what the level was derived from without opening the hazard.
 *
 * A null assessment is a residual risk not yet assessed (layout rule 14).
 * It reads "Not yet assessed" in the foundation text colour, never in a
 * badge's colour, so it cannot be taken for a low risk.
 */

import { Badge, Group } from "@mantine/core";

import { BADGE_VARIANT } from "@/components/badge/badgeColours";
import { BodyText, ErrorMessage } from "@/components/typography";
import { isRiskScore, type Assessment } from "@/lib/safety";

import { riskLevelColour } from "./riskLevelColour";

type Props = {
  /** The assessment, with the level the server derived, or null when not yet assessed */
  assessment: Assessment | null;
  /** Show the severity and likelihood in front of the level, as "S4 L3" */
  withScores?: boolean;
};

/** Wraps the level's words only between words. */
const WORDS_WHOLE = { root: { overflowWrap: "normal" } } as const;

/** The level and both scores in words, as a screen reader hears them. */
function describeAssessment(assessment: Assessment): string {
  return (
    `Risk level ${assessment.risk_level}, ${assessment.risk_label}: ` +
    `severity ${assessment.severity}, likelihood ${assessment.likelihood}`
  );
}

export default function RiskScoreBadge({ assessment, withScores = false }: Props) {
  if (assessment === null) return <BodyText>Not yet assessed</BodyText>;

  if (
    !isRiskScore(assessment.risk_level) ||
    !isRiskScore(assessment.severity) ||
    !isRiskScore(assessment.likelihood) ||
    typeof assessment.risk_label !== "string" ||
    !assessment.risk_label.trim()
  ) {
    return (
      <span role="alert">
        <ErrorMessage>Risk assessment unavailable: unsupported recorded values.</ErrorMessage>
      </span>
    );
  }
  const colour = riskLevelColour(assessment.risk_level);
  const words = describeAssessment(assessment);

  // The number in the badge and the words beside it, as text that wraps:
  // a badge of the whole label ran past the edge of a half-width card.
  // One name for the pair, so a screen reader hears the level once.
  // The words wrap between words, never inside one: a table cell sets
  // `overflow-wrap: anywhere`, which split "Undesirable" in a narrow
  // column, so the column grows to fit the longest word instead.
  return (
    <Group
      gap="xs"
      wrap={withScores ? "wrap" : "nowrap"}
      align="center"
      role="img"
      aria-label={words}
      styles={WORDS_WHOLE}
    >
      {withScores && (
        <BodyText>
          S{assessment.severity} L{assessment.likelihood}
        </BodyText>
      )}
      <Badge color={colour.bg} c={colour.text} variant={BADGE_VARIANT}>
        {assessment.risk_level}
      </Badge>
      <BodyText>{assessment.risk_label}</BodyText>
    </Group>
  );
}
