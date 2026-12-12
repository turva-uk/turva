/**
 * Badge colour palette
 *
 * This file exists as our badge colours must have a bg colour and associated
 * text colour.
 *
 * Centralised semantic colour tokens for all badge components.
 * Every badge must pick from this constrained set to ensure
 * consistent visual language across the application.
 */

/** Semantic badge colour names */
export type BadgeColour =
  "success" | "warning" | "outstanding" | "info" | "neutral" | "accent" | "alert" | "score";

export type BadgeColourConfig = {
  /** Mantine background colour */
  bg: string;
  /** Text colour (white for dark backgrounds, dark for light backgrounds) */
  text: string;
};

/**
 * Maps semantic colour names to background and text colours. The fills
 * are the status tokens from `theme.ts`, dark enough that white text on
 * them meets WCAG AA; neutral is the one pale fill and takes dark text.
 *
 * - success: teal - risk levels 1 and 2; active, completed, final, pass
 * - warning: cyan - risk level 3; draft, pending
 * - outstanding: pink - deactivated, cancelled, fail
 * - info: purple, the brand primary - upcoming, amended, admin, unread.
 *   A badge's info is not the blue `--info-color` the status colours use.
 * - neutral: yellow - staff, default
 * - accent: violet - incomplete, special states
 * - alert: red - risk levels 4 and 5; attention needed
 * - score: purple, the brand primary - a severity or likelihood, and
 *   "Not scored"
 *
 * Teal, cyan and red are shared by the risk levels and status badges,
 * such as a hazard's Open and Closed. A risk level always shows its
 * number and words, never its colour alone, so a new badge never puts a
 * number on those three.
 */
export const badgeColours: Record<BadgeColour, BadgeColourConfig> = {
  success: { bg: "var(--success-color)", text: "white" },
  warning: { bg: "var(--warning-color)", text: "white" },
  outstanding: { bg: "var(--outstanding-color)", text: "white" },
  info: { bg: "primary", text: "white" },
  neutral: { bg: "var(--neutral-color)", text: "dark" },
  accent: { bg: "var(--accent-color)", text: "white" },
  alert: { bg: "var(--alert-color)", text: "white" },
  // `primary` shade 6 in light mode and shade 7 in dark. Kept for scores
  // because purple is no risk level's colour, so a score, or a score not
  // given yet, cannot be read as a level.
  score: { bg: "primary", text: "white" },
};

/** Standard variant for all badges */
export const BADGE_VARIANT = "filled" as const;
