import type { RiskScore } from "@/lib/safety";
import { riskColourValues } from "@/theme";

/** The NHS name for each risk level's fill, as a person would say it. */
export const RISK_COLOUR_NAMES: Record<RiskScore, string> = {
  1: "Mint green",
  2: "Yellow",
  3: "Peach",
  4: "Dusky pink",
  5: "Dark orange",
};

/** How a risk level's badge is drawn: its fill, its text and whether it has the border. */
export type RiskLevelColour = {
  /** The level's own NHS fill, as a CSS variable */
  bg: string;
  /** The text on the fill: dark, since white fails on all five */
  text: string;
  /** Whether the level blocks go-live, so its badge carries the go-live border */
  blocksGoLive: boolean;
  /** The fill's hex, for a note that names it */
  hex: string;
};

/**
 * Whether a derived risk level blocks go-live: 4 or 5, as
 * `requires_elimination()` in `safety_file/risk.py` decides on the server.
 */
export function blocksGoLive(level: RiskScore): boolean {
  return level >= 4;
}

/**
 * The badge colour for a risk level the server derived: each level its own
 * fill, exactly as NHS Digital publishes them (`riskColourValues` in
 * `theme.ts`), with dark text. Levels 4 and 5 also carry a border, in
 * `--risk-blocks-go-live-border`, which sets level 4's dusky pink apart
 * from level 3's peach.
 *
 * It maps a level to a colour, and never works a level out (TH-008). It
 * takes only a level on the 1 to 5 scale, so a 0 or a 6 cannot be drawn
 * in the colour of an acceptable risk.
 * `RiskScoreBadge` draws with it, and Foundations/Colours shows it, so the
 * story cannot drift from the screen.
 */
export function riskLevelColour(level: RiskScore): RiskLevelColour {
  return {
    bg: `var(--risk-${level}-color)`,
    text: "var(--status-text-dark)",
    blocksGoLive: blocksGoLive(level),
    hex: riskColourValues[level],
  };
}
