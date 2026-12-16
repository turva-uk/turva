/**
 * Which set of risk colours the page draws in.
 *
 * Django's `RISK_COLOURS` setting chooses one set for the whole deployment,
 * and the session response carries it as `display.risk_colours`. The page
 * shows it as `data-risk-colours` on the `<html>` element, as Mantine shows
 * the colour scheme there, and `styles/risk-colours.css` picks the colours
 * from it. So no badge needs to know which set is chosen.
 *
 * Anything missing or unknown is the default, the colour-blind friendly
 * set, so the badges are never left without colours.
 */

import { DEFAULT_RISK_COLOUR_SET, RISK_COLOUR_SETS, type RiskColourSet } from "@/theme";

/** Whether a value is the name of a set of risk colours. */
export function isRiskColourSet(value: unknown): value is RiskColourSet {
  return RISK_COLOUR_SETS.some((set) => set === value);
}

/**
 * The set of risk colours a session response asks for, from its `display`.
 * The response is the server's, but read defensively: any shape but
 * `{ risk_colours: "colour-blind" | "nhs" }` gives the default.
 */
export function riskColourSetFrom(display: unknown): RiskColourSet {
  if (typeof display !== "object" || display === null || !("risk_colours" in display)) {
    return DEFAULT_RISK_COLOUR_SET;
  }

  const value = display.risk_colours;

  return isRiskColourSet(value) ? value : DEFAULT_RISK_COLOUR_SET;
}

/** Draw every risk badge on the page in one set of colours. */
export function applyRiskColourSet(
  set: RiskColourSet,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset["riskColours"] = set;
}
