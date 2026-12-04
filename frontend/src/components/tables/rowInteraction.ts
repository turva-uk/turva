import type { MouseEvent } from "react";

const CONTROLS =
  "a, button, input, select, textarea, label, summary, [tabindex], [contenteditable]:not([contenteditable=false]), [role=button], [role=link], [role=checkbox], [role=switch], [role=menuitem], [role=combobox], [role=slider]";

/**
 * Nested controls, including React portals, keep their own action.
 *
 * Only a control inside the row counts. One that wraps the row, such as
 * the page's `<main tabindex="-1">`, which the skip link focuses, holds
 * every row on the page, so counting it would stop every row opening.
 */
export function shouldActivateRow(event: MouseEvent<HTMLElement>): boolean {
  if (!(event.target instanceof Element)) return false;

  const control = event.target.closest(CONTROLS);

  return control === null || control.contains(event.currentTarget);
}
