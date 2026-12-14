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
 * Each level has its own colour, exactly as NHS Digital publishes them,
 * with dark text. Levels 4 and 5, which must be reduced before go-live,
 * also carry a border: red in light mode, white in dark. It sets level 4
 * apart from level 3, whose colours look alike.
 *
 * `compact` shows the number alone, for a table with two of these in a
 * row: a level's words run to "Acceptable if cost of reduction exceeds
 * benefit", and a badge never wraps. The number still says the level, not
 * the colour alone, and the words are in the tooltip and the screen
 * reader's label.
 *
 * @example
 * ```tsx
 * <RiskScoreBadge assessment={hazard.residual} />
 * <RiskScoreBadge assessment={hazard.residual} compact />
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
import AppTooltip from "@/components/tooltip/AppTooltip";
import { BodyText, ErrorMessage } from "@/components/typography";
import { isRiskScore, type Assessment } from "@/lib/safety";

import classes from "./RiskScoreBadge.module.css";
import { riskLevelColour } from "./riskLevelColour";

type Props = {
  /** The assessment, with the level the server derived, or null when not yet assessed */
  assessment: Assessment | null;
  /** Show the level's number alone, with its words in a tooltip */
  compact?: boolean;
  /** Show the severity and likelihood in front of the level, as "S4 L3" */
  withScores?: boolean;
};

/** The level and both scores in words, as a screen reader hears them. */
function describeAssessment(assessment: Assessment): string {
  return (
    `Risk level ${assessment.risk_level}, ${assessment.risk_label}: ` +
    `severity ${assessment.severity}, likelihood ${assessment.likelihood}`
  );
}

export default function RiskScoreBadge({
  assessment,
  compact = false,
  withScores = false,
}: Props) {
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
  const border = colour.blocksGoLive ? classes.blocksGoLive : undefined;
  const words = describeAssessment(assessment);

  if (compact) {
    return (
      <AppTooltip label={words}>
        <Badge
          color={colour.bg}
          c={colour.text}
          variant={BADGE_VARIANT}
          aria-label={words}
          tabIndex={0}
          role="img"
          className={border ? `mantine-focus-auto ${border}` : "mantine-focus-auto"}
        >
          {assessment.risk_level}
        </Badge>
      </AppTooltip>
    );
  }

  // The number in the badge and the words beside it, as text that wraps:
  // a badge of the whole label ran past the edge of a half-width card.
  // One name for the pair, so a screen reader hears the level once.
  return (
    <Group
      gap="xs"
      wrap={withScores ? "wrap" : "nowrap"}
      align="center"
      role="img"
      aria-label={words}
    >
      {withScores && (
        <BodyText>
          S{assessment.severity} L{assessment.likelihood}
        </BodyText>
      )}
      <Badge color={colour.bg} c={colour.text} variant={BADGE_VARIANT} className={border}>
        {assessment.risk_level}
      </Badge>
      <BodyText>{assessment.risk_label}</BodyText>
    </Group>
  );
}
