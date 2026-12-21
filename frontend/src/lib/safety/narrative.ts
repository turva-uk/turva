/**
 * A hazard's or mitigation's narrative, as a form opens it for editing and
 * as its page draws it.
 *
 * Turva sends the narrative's parts only to somebody who may edit, each
 * with its source, its hash and the server's reading of it, so a save can
 * name the parts left alone and send the ones written (ADR 0014). This
 * checks the answer's shape before a form trusts it. Anything else opens
 * the narrative read-only, never as a guess.
 *
 * Its page draws it from `narrative_reading`, the reading the server proved
 * its save with. That is checked here too: a reading of any other shape is
 * shown as one that cannot be drawn, never as an empty narrative.
 */

import type { DocumentNode, DocumentReading, NarrativeParts } from "@/api/types";
import type { OpenedBlock } from "@/components/markdown-editor/blocks";

/** What a new record opens with: no stored narrative, so nothing to keep. */
export const NEW_NARRATIVE: NarrativeParts = { blocks: [], unavailable: null };

/** Why a narrative whose parts Turva could not read opens read-only. */
export const UNREADABLE_NARRATIVE =
  "Turva could not read this narrative's parts, so it cannot be edited here. Reload the page, and ask an administrator if it happens again.";

/** Why a narrative whose reading Turva could not check is not drawn. */
export const UNREADABLE_NARRATIVE_READING =
  "Turva could not read this narrative, so it is not shown. Reload the page, and ask an administrator if it happens again.";

/**
 * The narrative's reading from a hazard's or mitigation's detail, checked.
 *
 * `DocumentNodes` checks each node against its allowlist as it draws it,
 * so this checks the reading's own shape.
 *
 * @param value - The detail's `narrative_reading`, as Turva sent it.
 * @returns The reading, or one that says it cannot be drawn.
 */
export function narrativeReadingOf(value: unknown): DocumentReading {
  const unreadable: DocumentReading = {
    available: false,
    reason: "unreadable",
    message: UNREADABLE_NARRATIVE_READING,
    blocks: [],
    unsupported: 0,
  };
  if (!isRecord(value)) return unreadable;

  const { available, reason, message, source, blocks, unsupported } = value;

  if (
    available === true &&
    isNodeList(blocks) &&
    typeof unsupported === "number" &&
    Number.isInteger(unsupported)
  ) {
    return { available, blocks, unsupported };
  }
  if (available === false && typeof reason === "string" && typeof message === "string") {
    return {
      available,
      reason,
      message,
      ...(typeof source === "string" ? { source } : {}),
      blocks: [],
      unsupported: 0,
    };
  }

  return unreadable;
}

/**
 * Whether a record's page has a narrative to show: something to draw, or a
 * reason it cannot be drawn. An empty narrative shows no section.
 *
 * @param reading - The detail's `narrative_reading`.
 * @returns True when the page shows the narrative's section.
 */
export function hasNarrative(reading: DocumentReading): boolean {
  return !reading.available || reading.blocks.length > 0;
}

/**
 * The narrative's parts from a hazard's or mitigation's detail, checked.
 *
 * @param value - The detail's `narrative`, as Turva sent it.
 * @returns The parts, or none and the reason it cannot be edited, with
 *   the file's site settings when Turva sent them.
 */
export function narrativePartsOf(value: unknown): NarrativeParts {
  if (!isRecord(value)) return { blocks: null, unavailable: UNREADABLE_NARRATIVE };

  const { blocks, unavailable, marks, callouts } = value;
  // How the file's own site reads Markdown, so the editor reads and makes
  // what it shows. Left out when not a yes or no, and the editor then takes
  // an older file's reading: no underline or strikethrough, and `!!! note`
  // a callout, which it locks.
  const site = {
    ...(typeof marks === "boolean" ? { marks } : {}),
    ...(typeof callouts === "boolean" ? { callouts } : {}),
  };

  if (blocks === null && typeof unavailable === "string" && unavailable) {
    return { blocks: null, unavailable, ...site };
  }
  if (Array.isArray(blocks) && unavailable === null && blocks.every(isOpenedBlock)) {
    return { blocks, unavailable: null, ...site };
  }

  return { blocks: null, unavailable: UNREADABLE_NARRATIVE };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A list of nodes, each an object; `DocumentNodes` checks each one's type as it draws it. */
function isNodeList(value: unknown): value is DocumentNode[] {
  return Array.isArray(value) && value.every(isRecord);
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
