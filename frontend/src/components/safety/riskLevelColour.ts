import type { RiskScore } from "@/lib/safety";
import { DEFAULT_RISK_COLOUR_SET, riskColourSets, type RiskColourSet } from "@/theme";

/** Each set's name for each risk level's fill, as a person would say it. */
export const RISK_COLOUR_NAMES: Record<RiskColourSet, Record<RiskScore, string>> = {
  "colour-blind": {
    1: "Sage green",
    2: "Yellow",
    3: "Light orange",
    4: "Orange",
    5: "Red",
  },
  nhs: {
    1: "Mint green",
    2: "Yellow",
    3: "Peach",
    4: "Dusky pink",
    5: "Dark orange",
  },
};

/** How a risk level's badge is drawn: its fill and its text. */
export type RiskLevelColour = {
  /** The level's fill, as a CSS variable, in whichever set the page draws */
  bg: string;
  /** The text on the fill, as a CSS variable: white or dark, by set and level */
  text: string;
  /** The fill's hex in the set asked for, for a note that names it */
  hex: string;
};

/**
 * The badge colour for a risk level the server derived: each level its own
 * fill and text, from the set of risk colours the deployment chose
 * (`riskColourSets` in `theme.ts`). The badge draws CSS variables, which
 * `styles/risk-colours.css` points at the chosen set, so `set` changes only
 * `hex`, for a note that names the colour. No level carries a border.
 *
 * It maps a level to a colour, and never works a level out (TH-008). It
 * takes only a level on the 1 to 5 scale, so a 0 or a 6 cannot be drawn
 * in the colour of an acceptable risk.
 * `RiskScoreBadge` draws with it, and Foundations/Colours shows it, so the
 * story cannot drift from the screen.
 */
export function riskLevelColour(
  level: RiskScore,
  set: RiskColourSet = DEFAULT_RISK_COLOUR_SET,
): RiskLevelColour {
  return {
    bg: `var(--risk-${level}-color)`,
    text: `var(--risk-${level}-text)`,
    hex: riskColourSets[set].fills[level],
  };
}
