/**
 * Whose change a `ChangeMark` shows, and the colour of its stripe for each.
 * Kept apart from the component, so the component file exports only it.
 */

import type { StatusColourName } from "@/styles/semanticColours";

/** Whose change it is, which sets the stripe's colour. */
export type ChangeTone = "mine" | "theirs" | "decided";

/** The stripe's status colour for each kind of change, drawn in its `fg`. */
export const TONE_STRIPES: Readonly<Record<ChangeTone, StatusColourName>> = {
  mine: "accent",
  theirs: "info",
  decided: "success",
};
