/**
 * A hazard's or mitigation's narrative, reopened on a newer version after
 * a refused save, as a document is (#260).
 *
 * When the person changed the narrative, their parts are carried over onto
 * the newer one with `conflictOpening()`, and each part both people
 * changed is a clash for them to decide, exactly as on a document page.
 * When they did not, the newer narrative simply opens: there is nothing
 * of theirs to carry.
 */

import type { NarrativeParts, RecordChanges } from "@/api/types";
import { classifyBlocks, type SaveEntry } from "@/components/markdown-editor/blocks";
import { compareVersions } from "@/components/markdown-editor/conflict";
import {
  conflictOpening,
  type DocumentConflict,
} from "@/components/markdown-editor/conflictEditing";

/**
 * The conflict to reopen the narrative's editor on, or undefined when the
 * person sent no narrative.
 *
 * @param opened - The narrative's parts as the form opened them.
 * @param sent - The narrative's entries the refused save sent, if any.
 * @param newer - The newer version's narrative parts.
 * @param changes - Who changed what, from the server's `changed_since`.
 * @throws Error when the newer narrative cannot be edited, or the
 *   comparison cannot be shown. Nothing is reopened then.
 */
export function reopenNarrative(
  opened: NarrativeParts,
  sent: readonly SaveEntry[] | undefined,
  newer: NarrativeParts,
  changes: RecordChanges,
): DocumentConflict | undefined {
  if (sent === undefined) return undefined;
  if (opened.blocks === null) {
    throw new Error("The narrative you opened could not be edited, so it cannot be compared.");
  }
  if (newer.blocks === null) {
    throw new Error(newer.unavailable ?? "Turva cannot open the newer narrative for editing.");
  }

  const conflict: DocumentConflict = {
    stretches: compareVersions(opened.blocks, sent, newer.blocks, changes.blocks),
    changes,
  };

  // Opened here first, so a comparison the editor cannot show stops the
  // reopening, and the draft stays on screen as it was.
  conflictOpening(
    classifyBlocks(newer.blocks, newer.marks ?? false, newer.callouts ?? true),
    conflict,
  );

  return conflict;
}
