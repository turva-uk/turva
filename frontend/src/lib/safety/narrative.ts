/**
 * A hazard's or mitigation's narrative, as a form opens it for editing.
 *
 * Turva sends the narrative's parts only to somebody who may edit, each
 * with its source, its hash and the server's reading of it, so a save can
 * name the parts left alone and send the ones written (ADR 0014). This
 * checks the answer's shape before a form trusts it. Anything else opens
 * the narrative read-only, never as a guess.
 */

import type { NarrativeParts } from "@/api/types";
import type { OpenedBlock } from "@/components/markdown-editor/blocks";

/** What a new record opens with: no stored narrative, so nothing to keep. */
export const NEW_NARRATIVE: NarrativeParts = { blocks: [], unavailable: null };

/** Why a narrative whose parts Turva could not read opens read-only. */
export const UNREADABLE_NARRATIVE =
  "Turva could not read this narrative's parts, so it cannot be edited here. Reload the page, and ask an administrator if it happens again.";

/**
 * The narrative's parts from a hazard's or mitigation's detail, checked.
 *
 * @param value - The detail's `narrative`, as Turva sent it.
 * @returns The parts, or none and the reason it cannot be edited.
 */
export function narrativePartsOf(value: unknown): NarrativeParts {
  if (!isRecord(value)) return { blocks: null, unavailable: UNREADABLE_NARRATIVE };

  const { blocks, unavailable } = value;

  if (blocks === null && typeof unavailable === "string" && unavailable) {
    return { blocks: null, unavailable };
  }
  if (Array.isArray(blocks) && unavailable === null && blocks.every(isOpenedBlock)) {
    return { blocks, unavailable: null };
  }

  return { blocks: null, unavailable: UNREADABLE_NARRATIVE };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOpenedBlock(value: unknown): value is OpenedBlock {
  return (
    isRecord(value) &&
    Number.isInteger(value["id"]) &&
    typeof value["kind"] === "string" &&
    typeof value["text"] === "string" &&
    typeof value["sha256"] === "string" &&
    Array.isArray(value["structure"]) &&
    typeof value["editable"] === "boolean"
  );
}
