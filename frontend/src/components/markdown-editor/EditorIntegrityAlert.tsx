/**
 * EditorIntegrityAlert Component
 *
 * The one loud failure of editing a safety document: Turva could not be
 * sure a document would stay exactly as written, so it did nothing. It
 * says what happened, that nothing was opened or nothing was saved, that
 * the draft is kept where there is one, and what to do next: the general
 * advice, unless the reason already says how to put it right. It takes
 * focus as it appears, so a keyboard or screen reader user lands on it.
 *
 * It never offers to save anyway. There is no way past it but to change
 * the parts it names, or to ask an administrator.
 *
 * Built on `FormStatus`, so it looks and behaves as every other failure in
 * a form does.
 *
 * @example
 * ```tsx
 * <EditorIntegrityAlert failure={{ kind: "cannot-open" }} />
 * <EditorIntegrityAlert
 *   failure={{ kind: "not-saved", detail: response.detail, parts: ["Part 3"] }}
 * />
 * ```
 */

import { FormStatus } from "@/components/form/Form";

/** What went wrong. */
export type EditorIntegrityFailure =
  /** The server, or the browser, would not open the document for editing. */
  | { kind: "cannot-open" }
  /**
   * After a save met a newer version, Turva cannot show the newer version
   * with the person's changes carried over. `detail` says why.
   */
  | { kind: "cannot-compare"; detail: string }
  /**
   * A save was refused, by `buildSave()` in the browser or by the server.
   * `detail` is its reason, and `parts` names the parts concerned, such as
   * "Part 3", when it named any. `saysWhatToDo` is set when the reason
   * already says how to put it right, so no general advice follows it.
   */
  | { kind: "not-saved"; detail: string; parts?: readonly string[]; saysWhatToDo?: boolean };

export interface EditorIntegrityAlertProps {
  failure: EditorIntegrityFailure;
}

export const CANNOT_OPEN =
  "Turva cannot open this document for editing without risking a change you did not make. " +
  "Ask an administrator to check it.";

export const NEXT_STEP =
  "Change the parts named, or put back their original text, then save again. If it happens " +
  "again, ask an administrator to check the document.";

/** The reason, without the "Nothing was saved." the title already says. */
function reasonOf(detail: string): string {
  return detail.replace(/^\s*Nothing was saved\.\s*/, "").trim();
}

export default function EditorIntegrityAlert({ failure }: EditorIntegrityAlertProps) {
  if (failure.kind === "cannot-open") {
    return (
      <FormStatus
        variant="error"
        title="This document cannot be edited"
        description={CANNOT_OPEN}
      />
    );
  }

  if (failure.kind === "cannot-compare") {
    return (
      <FormStatus
        variant="error"
        title="Turva cannot show what changed"
        description={failure.detail}
      />
    );
  }

  const parts = failure.parts ?? [];
  const reason = reasonOf(failure.detail);

  return (
    <FormStatus
      // A new refusal while one still shows is a new card, so it takes
      // focus again rather than leaving it on the button that was pressed.
      key={JSON.stringify(failure)}
      variant="error"
      title="Nothing was saved"
      description={[
        reason,
        parts.length > 0 ? `The parts concerned: ${parts.join(", ")}.` : "",
        failure.saysWhatToDo === true ? "" : NEXT_STEP,
      ]
        .filter((sentence) => sentence !== "")
        .join(" ")}
      retainsDraft
    />
  );
}
