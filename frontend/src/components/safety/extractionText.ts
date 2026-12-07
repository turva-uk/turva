/**
 * Words for a reading of a supplier's document: where an item was read,
 * why one could not be, and which reader read it.
 *
 * Shared by `ExtractionReview`, `ExtractionItem` and the pages that list
 * a reading, so the same item is described the same way everywhere.
 */

import type {
  DecisionEntry,
  Extraction,
  ExtractionCandidate,
  ItemLocation,
  UnreadableItem,
  UnreadableReason,
} from "@/lib/safety";

/** An item of a reading: a row Turva read, or content it could not. */
export type ExtractionItemData = ExtractionCandidate | UnreadableItem;

/** Short words for why Turva could not read an item, for a table cell. */
export const UNREADABLE_LABEL: Record<UnreadableReason, string> = {
  merged_cells: "Merged cells",
  image_only: "Only a picture",
  no_text_layer: "No text to read",
  unsupported_construct: "Laid out in a way Turva cannot read",
  outside_table: "No hazard table found",
};

/** Why Turva could not read an item, in a sentence. */
export const UNREADABLE_REASON: Record<UnreadableReason, string> = {
  merged_cells:
    "A cell in this row spans more than one column, so Turva cannot line its cells up with the headings.",
  image_only: "This row holds only a picture, and Turva does not read text from pictures.",
  no_text_layer:
    "The document has no text to read: it is a scan or pictures of pages. Turva does not read text from images.",
  unsupported_construct:
    "This row is laid out in a way Turva cannot read, such as a table inside a cell, or more or fewer cells than the headings.",
  outside_table: "Turva found no hazard table it could read in the document.",
};

const READERS: Record<string, string> = {
  "turva-docx-table": "Turva's Word table reader",
  "turva-pdf-table": "Turva's PDF table reader",
};

/** A candidate, rather than an item Turva could not read. */
export function isCandidate(item: ExtractionItemData): item is ExtractionCandidate {
  return "cells" in item;
}

/** Where in the document an item was read, such as "Page 2, table 1, row 3". */
export function locationText(location: ItemLocation): string {
  const parts: string[] = [];

  if (location.page !== undefined) parts.push(`page ${location.page}`);
  if (location.table !== undefined) parts.push(`table ${location.table}`);
  if (location.row !== undefined) parts.push(`row ${location.row}`);
  if (parts.length === 0) return "The whole document";

  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Which reader read the document, and which version of it. */
export function readerText(extractor: Extraction["extractor"]): string {
  const name = READERS[extractor.name] ?? extractor.name;
  return `${name}, version ${extractor.version}`;
}

/** Every item of a reading in the supplier's own order: the table's rows, top to bottom. */
export function itemsInOrder(extraction: Extraction): ExtractionItemData[] {
  const items: ExtractionItemData[] = [...extraction.candidates, ...extraction.unreadable];

  // An item with no row describes the whole document, so it comes first.
  return items.sort((a, b) => (a.location.row ?? 0) - (b.location.row ?? 0));
}

/** The supplier's own name for an item: its reference and hazard, or what Turva could see. */
export function itemName(item: ExtractionItemData): string {
  if (!isCandidate(item)) return item.excerpt.trim() || UNREADABLE_LABEL[item.reason];

  const named = [item.supplier_id.trim(), item.title.trim()].filter(Boolean).join(" ");
  return named || "No hazard name";
}

/** A heading for an item: the supplier's name for a row, or why Turva could not read it. */
export function itemTitle(item: ExtractionItemData): string {
  if (isCandidate(item)) return `${item.id}: ${itemName(item)}`;

  return `${item.id}: could not be read (${UNREADABLE_LABEL[item.reason].toLowerCase()})`;
}

/** How many rows were read and how many were not, in a sentence. */
export function countsText(extraction: Extraction): string {
  const { counts } = extraction;

  // A document with no readable table is one item with no row, never "0 rows".
  if (extraction.unreadable.some((item) => item.location.row === undefined)) {
    return "Turva could not read a hazard table in this document, so its hazards need checking by hand.";
  }

  const rows = counts.rows_seen === 1 ? "1 row" : `${counts.rows_seen} rows`;
  return `${rows}: ${counts.candidates} read, ${counts.unreadable} could not be read.`;
}

/**
 * What a reading holds, in a sentence a CSO can act on: how many rows the
 * supplier's table has, how many Turva copied, and where the rest are.
 */
export function readingSummary(extraction: Extraction): string {
  const { counts } = extraction;

  // A document with no readable table says so, as `countsText` does.
  if (extraction.unreadable.some((item) => item.location.row === undefined)) {
    return countsText(extraction);
  }

  const rows = counts.rows_seen === 1 ? "1 row" : `${counts.rows_seen} rows`;

  if (counts.unreadable === 0) {
    return `The supplier's table has ${rows}, and Turva copied every one.`;
  }

  const listed = counts.unreadable === 1 ? "it is" : "they are";
  return `The supplier's table has ${rows}. Turva copied ${counts.candidates}, and could not copy ${counts.unreadable}: ${listed} listed below for you to check by hand.`;
}

/** A hazard list in words: "HAZ-005", "HAZ-005 and HAZ-006", "HAZ-004, HAZ-005 and HAZ-006". */
function hazardList(ids: string[]): string {
  if (ids.length <= 1) return ids.join("");
  return `${ids.slice(0, -1).join(", ")} and ${ids.at(-1) ?? ""}`;
}

/** An item's standing decision in a few words, for a table cell. */
export function decisionLabel(entry: DecisionEntry | undefined): string {
  if (!entry) return "Not yet decided";

  switch (entry.decision) {
    case "promoted":
      return `Added as ${entry.hazard ?? "a new hazard"}`;
    case "linked":
      return `Linked to ${entry.hazard ?? "a hazard"}`;
    case "excluded":
      return "Left out";
    case "acknowledged":
      return "Acknowledged";
    case "revoked":
      return "Not yet decided";
  }
}

/** An item's standing decision in a sentence, with its reason. */
export function decisionText(entry: DecisionEntry): string {
  const reason = entry.reason?.trim();

  switch (entry.decision) {
    case "promoted":
      return `Added to the hazard log as ${entry.hazard ?? "a new hazard"}, in the CSO's own words and scores.`;
    case "linked":
      return `Linked to ${entry.hazard ?? "a hazard"}, already in the hazard log.`;
    case "excluded":
      return `Left out of the hazard log. Why: ${reason ?? ""}`;
    case "acknowledged": {
      const transcribed = entry.hazards?.length
        ? ` Transcribed by hand as ${hazardList(entry.hazards)}.`
        : "";
      return `Acknowledged. What was checked: ${reason ?? ""}${transcribed}`;
    }
    case "revoked":
      return "Not yet decided.";
  }
}
