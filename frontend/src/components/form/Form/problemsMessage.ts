/**
 * The words a form shows when a press finds problems: "Please check the
 * highlighted fields" with "1 field needs attention." or "N fields need
 * attention.". One helper, so every form says it the same way. The
 * document editor says "parts", since what needs attention there is a part
 * of a document. The message counts the problems and never lists them:
 * each one is shown beside its own field or part.
 */

import type { FormStatusMessage } from "./FormContext";

/** What needs attention: a form's fields, or a document's parts. */
export type ProblemNoun = "field" | "part";

export function problemsMessage(count: number, noun: ProblemNoun = "field"): FormStatusMessage {
  return {
    title: `Please check the highlighted ${noun}s`,
    description:
      count === 1 ? `1 ${noun} needs attention.` : `${count} ${noun}s need attention.`,
  };
}
