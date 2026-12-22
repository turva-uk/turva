/**
 * What a hazard or mitigation save sends for its narrative.
 *
 * A narrative is saved as a document is: the parts left alone by their id
 * and hash, and the parts written, from `DocumentDraft.prepareSave()`. The
 * server proves the result before anything is written (ADR 0014). A
 * narrative nobody changed is left out of the save, so the server keeps it
 * exactly as stored.
 */

import type { NarrativeParts } from "@/api/types";
import type { DocumentDraft, EditorIntegrityFailure } from "@/components/markdown-editor";
import { type SaveEntry, UncheckedPartsError } from "@/components/markdown-editor/blocks";
import { UndecidedChangesError } from "@/components/markdown-editor/conflictEditing";

import { refusalOf } from "./documentSaveOutcome";

export type NarrativeSave =
  /** Send these entries, or leave the narrative out when there are none */
  | { kind: "send"; entries?: SaveEntry[] }
  /**
   * Do not save: the editor has shown why beside each part, such as an
   * unticked box. `count` is how many parts need attention, for the page's
   * message below its title.
   */
  | { kind: "stop"; count: number }
  /** Do not save: Turva could not prove the narrative's save, and says why */
  | { kind: "refused"; failure: EditorIntegrityFailure };

/**
 * The narrative's share of a save.
 *
 * @param parts - The narrative's parts, as the form opened them.
 * @param draft - What the narrative's editor last handed back, or null
 *   before it opened.
 */
export function narrativeSave(
  parts: NarrativeParts,
  draft: DocumentDraft | null,
): NarrativeSave {
  // Nothing to send: it could not be edited, or nobody changed it.
  if (parts.blocks === null || draft === null || !draft.changed) return { kind: "send" };

  try {
    return { kind: "send", entries: draft.prepareSave() };
  } catch (error) {
    if (error instanceof UncheckedPartsError)
      return { kind: "stop", count: error.blocks.length };
    if (error instanceof UndecidedChangesError) return { kind: "stop", count: error.count };

    const outcome = refusalOf(error);

    return outcome.kind === "refused"
      ? { kind: "refused", failure: outcome.failure }
      : { kind: "stop", count: 1 };
  }
}
