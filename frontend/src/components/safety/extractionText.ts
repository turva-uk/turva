/**
 * Words for a reading of a supplier's document: where an item was read,
 * why one could not be, and which reader read it.
 *
 * Shared by `ExtractionReview`, `ExtractionItem` and the pages that list
 * a reading, so the same item is described the same way everywhere.
 */

import type {
  ColumnMap,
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
  // The stored reason says "image_only", but a reader gives it to a row that
  // holds a picture anywhere, such as a score drawn as one.
  image_only: "Holds a picture",
  no_text_layer: "No text to read",
  unsupported_construct: "Laid out in a way Turva cannot read",
  outside_table: "No hazard table found",
};

/** Why Turva could not read an item, in a sentence. */
export const UNREADABLE_REASON: Record<UnreadableReason, string> = {
  merged_cells:
    "A cell in this row is merged with a cell beside, above or below it, so Turva cannot line its cells up with the headings.",
  image_only:
    "Part of this row is a picture, and Turva does not read text from pictures, so it cannot read the row whole.",
  no_text_layer:
    "There is no text to read here: it is a scan or a picture of a page. Turva does not read text from images.",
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

/** How many rows were extracted and how many could not be read, in a sentence. */
export function countsText(extraction: Extraction): string {
  const { counts } = extraction;

  // A document with no readable table is one item with no row, never "0 rows".
  if (extraction.unreadable.some((item) => item.location.row === undefined)) {
    return "Turva could not read a hazard table in this document, so its hazards need checking by hand.";
  }

  const rows = counts.rows_seen === 1 ? "1 row" : `${counts.rows_seen} rows`;
  return `${rows}: ${counts.candidates} extracted, ${counts.unreadable} could not be read.`;
}

/** The tables a reading read, from its locator: one, or a continued log's several. */
export function readTables(locator: Record<string, unknown>): number[] {
  const several = locator.tables;
  if (Array.isArray(several)) {
    return several.filter((each): each is number => Number.isInteger(each) && each > 0);
  }

  const one = locator.table;
  return typeof one === "number" && Number.isInteger(one) && one > 0 ? [one] : [];
}

/** The pages of a PDF reading, and the tables of a Word one, from its locator. */
function tablesRead(extraction: Extraction): { pages: number[]; tables: number[] } {
  const { locator } = extraction.table;
  const pages = Array.isArray(locator.pages)
    ? locator.pages.filter((page): page is number => Number.isInteger(page) && page > 0)
    : [];

  return { pages, tables: readTables(locator) };
}

/** "1st", "2nd", "3rd", "4th", "11th", "21st": a count as English writes it. */
function ordinal(count: number): string {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 13) return `${count}th`;
  if (last === 1) return `${count}st`;
  if (last === 2) return `${count}nd`;
  if (last === 3) return `${count}rd`;

  return `${count}th`;
}

/** Numbers in words: "5", "5 and 7", "5, 7, 8 and 9". */
function numberList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;
}

/**
 * Which of the document's tables a reading read, such as "The 6th table in
 * the Word document was read." Empty when no table was read.
 *
 * Turva counts every table in a Word document, captioned or not, so the
 * count is given as an ordinal: "the 6th table" cannot be mistaken for the
 * supplier's own caption, such as "Table 4", which skips the tables it does
 * not caption. A PDF reading names the pages its table runs over instead.
 */
export function tableReadText(extraction: Extraction): string {
  const { pages, tables } = tablesRead(extraction);

  if (pages.length > 0) {
    const where = pages.length === 1 ? "page" : "pages";
    return `The table on ${where} ${numberList(pages.map(String))} of the PDF was read.`;
  }

  if (tables.length === 0) return "";

  const counted = numberList(tables.map(ordinal));
  return tables.length === 1
    ? `The ${counted} table in the Word document was read.`
    : `The ${counted} tables in the Word document were read.`;
}

/** A piece of a sentence: plain words, or a count to show in bold. */
export type SummaryPart = string | { bold: string };

/**
 * What a reading holds, in a sentence a CSO can act on: how many rows the
 * supplier's table has, how many Turva copied, and where the rest are. The
 * counts are marked bold, so they stand out from the words around them.
 */
/**
 * The words before the row count, which stands as its own point under the
 * sentence naming the tables read: "Together, the supplier's tables have"
 * for a Word log split over several, and "The supplier's table has" for one,
 * a PDF's included however many pages it runs over.
 */
function rowsOpening(extraction: Extraction): string {
  const { pages, tables } = tablesRead(extraction);
  const several = pages.length === 0 && tables.length > 1;

  return several ? "Together, the supplier's tables have " : "The supplier's table has ";
}

export function readingSummary(extraction: Extraction): SummaryPart[] {
  const { counts } = extraction;

  // A document with no readable table says so, as `countsText` does.
  if (extraction.unreadable.some((item) => item.location.row === undefined)) {
    return [countsText(extraction)];
  }

  const rows = counts.rows_seen === 1 ? "1 row" : `${counts.rows_seen} rows`;
  const opening = rowsOpening(extraction);

  if (counts.unreadable === 0) {
    return [opening, { bold: rows }, ", and Turva ", { bold: "copied every one" }, "."];
  }

  return [
    opening,
    { bold: rows },
    ". Turva ",
    { bold: `copied ${counts.candidates}` },
    " and ",
    { bold: `could not copy ${counts.unreadable}` },
    ".",
  ];
}

/** A hazard list in words: "HAZ-005", "HAZ-005 and HAZ-006", "HAZ-004, HAZ-005 and HAZ-006". */
export function hazardList(ids: string[]): string {
  if (ids.length <= 1) return ids.join("");
  return `${ids.slice(0, -1).join(", ")} and ${ids.at(-1) ?? ""}`;
}

/**
 * What has happened to a row so far, for the table's "Progress" cell: whether
 * Turva extracted it, then whether it went into the hazard log. A row decided
 * another way is "not imported", with no "yet", since it will not be. A row
 * Turva could not read gives the reason in brackets, then its decision.
 */
export function processLabel(
  item: ExtractionItemData,
  entry: DecisionEntry | undefined,
): string {
  const decision = entry?.decision === "revoked" ? undefined : entry;
  const named = decision ? hazardList(namedHazards(decision)) : "";
  const read = isCandidate(item)
    ? "Extracted"
    : `Could not be read (${UNREADABLE_LABEL[item.reason].toLowerCase()})`;

  switch (decision?.decision) {
    case "promoted":
      return `${read} and imported as ${named || "a new hazard"}`;
    case "linked":
      return `${read} and imported into pre-existing ${named || "hazard"}`;
    case "excluded":
      return `${read}, not imported: left out`;
    case "acknowledged":
      // Written before layout rule 15, when an unreadable item was acknowledged.
      return named ? `${read}, imported by hand as ${named}` : `${read}, not imported`;
    default:
      return isCandidate(item) ? `${read}, not yet imported` : `${read}, not yet decided`;
  }
}

/**
 * The hazards a decision names: its `hazards`, or the one `hazard` of an
 * entry written before layout rule 15.
 */
export function namedHazards(entry: DecisionEntry): string[] {
  if (entry.hazards?.length) return entry.hazards;
  return entry.hazard ? [entry.hazard] : [];
}

/** An item's standing decision in a sentence, with its reason. */
export function decisionText(entry: DecisionEntry): string {
  const reason = entry.reason?.trim();
  const named = hazardList(namedHazards(entry));
  const unread = entry.item.startsWith("U-");

  switch (entry.decision) {
    case "promoted":
      return unread
        ? `Added to the hazard log as ${named || "a new hazard"}, written by the CSO from the supplier's row. Nothing was copied from it.`
        : `Added to the hazard log as ${named || "a new hazard"}, checked and scored by the CSO.`;
    case "linked":
      return `Imported into pre-existing ${named || "hazard"}, already in the hazard log.`;
    case "excluded":
      return `Left out of the hazard log. Why: ${reason ?? ""}`;
    case "acknowledged": {
      const transcribed = named ? ` Transcribed by hand as ${named}.` : "";
      return `Acknowledged. What was checked: ${reason ?? ""}${transcribed}`;
    }
    case "revoked":
      return "Not yet decided.";
  }
}

/**
 * What each of the reader's problem codes means, as a badge in the score's
 * place: `severity_not_mapped` is "Not set", because no column was chosen.
 */
const UNREAD: Record<string, string> = {
  not_mapped: "Not set",
  missing: "Empty",
  not_integer: "Cannot read",
};

/**
 * Why Turva holds no score for one of the supplier's scores, in sentence
 * case, such as "Not set"; null when it read a score.
 */
export function unreadScore(
  item: ExtractionCandidate,
  key: "severity" | "likelihood",
): string | null {
  if (item.supplier_assessment[key] !== null) return null;

  const problem = item.problems.find((code) => code.startsWith(`${key}_`));
  const reason = problem ? UNREAD[problem.slice(key.length + 1)] : undefined;

  return reason ?? "Cannot read";
}

/** A heading that names a score, which is never the supplier's risk column. */
const SCORE_HEADING = /\b(severity|sev|likelihood|probability)\b/i;

/** A heading with its spacing and line breaks as single spaces. */
function oneLine(text: string): string {
  return text.split(/\s+/).filter(Boolean).join(" ");
}

/**
 * The supplier's own risk column: one no field reads, whose heading names
 * a risk, such as "Risk" or "Risk rating", and no score. Where a log scores
 * each hazard twice, under "Initial risk" and "Residual risk", it is the
 * risk column of the pair the scores were read from. Null when the table
 * has none.
 */
export function supplierRisk(
  item: ExtractionCandidate,
  headers: string[],
  columnMap: ColumnMap,
): { heading: string; cell: string } | null {
  const used = new Set(Object.values(columnMap));
  const columns = headers
    .map((heading, index) => ({ heading, index }))
    .filter(
      ({ heading, index }) =>
        !used.has(index) && /\brisk\b/i.test(heading) && !SCORE_HEADING.test(heading),
    );
  // "Residual risk Severity" belongs with "Residual risk Risk".
  const severity =
    columnMap.severity === null ? "" : oneLine(headers[columnMap.severity] ?? "");
  const group = severity.replace(SCORE_HEADING, "").trim().toLowerCase();
  const column =
    (group &&
      columns.find(({ heading }) => oneLine(heading).toLowerCase().startsWith(group))) ||
    columns[0];

  if (column === undefined) return null;
  return { heading: column.heading, cell: item.cells[column.index] ?? "" };
}
