import type { RiskScore } from "@/lib/safety";

/**
 * The badge colour for a risk level the server derived: teal for 1 and 2,
 * cyan for 3, red for 4 and 5.
 *
 * It maps a level to a colour, and never works a level out (TH-008). It
 * takes only a level on the 1 to 5 scale, so a 0 or a 6 cannot be drawn
 * in teal, the colour of an acceptable risk.
 * `RiskScoreBadge` draws with it, and Foundations/Colours shows it, so the
 * story cannot drift from the screen.
 */
export function riskLevelColour(level: RiskScore): "success" | "warning" | "alert" {
  if (level >= 4) return "alert";
  if (level === 3) return "warning";

  return "success";
}
