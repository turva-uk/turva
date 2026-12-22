/**
 * What a highlight asks the reader to do with the element it points at.
 *
 * A guide names one of these for each highlight, and each gives one fixed
 * label, so the same instruction always reads the same way.
 */

/** What the reader does with the highlighted element. */
export type HighlightAction = "read" | "press" | "type" | "choose";

/** Every action, in the order `Highlight.mdx` lists them. */
export const HIGHLIGHT_ACTIONS: readonly HighlightAction[] = [
  "read",
  "press",
  "type",
  "choose",
];

/** The label each action shows above its highlight. */
export const ACTION_LABELS: Readonly<Record<HighlightAction, string>> = {
  read: "Read this",
  press: "Press this",
  type: "Type here",
  choose: "Choose one",
};

/** Whether *value* is one of the four actions. */
export function isHighlightAction(value: unknown): value is HighlightAction {
  return typeof value === "string" && (HIGHLIGHT_ACTIONS as readonly string[]).includes(value);
}
