import { describe, expect, it } from "vitest";

import type { DecisionEntry } from "@/api/types";
import { SAMPLE_CANDIDATE, SAMPLE_EXTRACTION, SAMPLE_UNREADABLE } from "@/test/safetyFile";
import {
  decisionText,
  processLabel,
  readingSummary,
  tableReadText,
  UNREADABLE_REASON,
} from "./extractionText";

function entry(
  decision: DecisionEntry["decision"],
  more: Partial<DecisionEntry> = {},
): DecisionEntry {
  return { item: "C-001", decision, opened_version: "abc123", ...more };
}

describe("processLabel", () => {
  it.each([
    [undefined, "Extracted, not yet imported"],
    [entry("revoked"), "Extracted, not yet imported"],
    [entry("promoted", { hazard: "HAZ-001" }), "Extracted and imported as HAZ-001"],
    [
      entry("linked", { hazard: "HAZ-002" }),
      "Extracted and imported into pre-existing HAZ-002",
    ],
    [entry("excluded", { reason: "Not used here" }), "Extracted, not imported: left out"],
    [
      entry("promoted", { hazards: ["HAZ-001", "HAZ-003"] }),
      "Extracted and imported as HAZ-001 and HAZ-003",
    ],
    [
      entry("linked", { hazards: ["HAZ-001", "HAZ-002"] }),
      "Extracted and imported into pre-existing HAZ-001 and HAZ-002",
    ],
  ])("says whether an extracted row was imported: %#", (decided, label) => {
    expect(processLabel(SAMPLE_CANDIDATE, decided)).toBe(label);
  });

  it.each([
    [undefined, "Could not be read (merged cells), not yet decided"],
    [entry("revoked"), "Could not be read (merged cells), not yet decided"],
    [
      entry("acknowledged", { reason: "Read it by hand", hazards: ["HAZ-005", "HAZ-006"] }),
      "Could not be read (merged cells), imported by hand as HAZ-005 and HAZ-006",
    ],
    [
      entry("acknowledged", { reason: "Nothing in it" }),
      "Could not be read (merged cells), not imported",
    ],
    [
      entry("promoted", { hazards: ["HAZ-005", "HAZ-006"] }),
      "Could not be read (merged cells) and imported as HAZ-005 and HAZ-006",
    ],
    [
      entry("linked", { hazards: ["HAZ-002"] }),
      "Could not be read (merged cells) and imported into pre-existing HAZ-002",
    ],
    [
      entry("excluded", { reason: "Heading material" }),
      "Could not be read (merged cells), not imported: left out",
    ],
  ])("gives an unreadable row's reason, then its decision: %#", (decided, label) => {
    expect(processLabel(SAMPLE_UNREADABLE, decided)).toBe(label);
  });

  it("says a row with a picture in it holds one, not that it is only a picture", () => {
    const pictured = { ...SAMPLE_UNREADABLE, reason: "image_only" as const };

    expect(processLabel(pictured, undefined)).toBe(
      "Could not be read (holds a picture), not yet decided",
    );
    expect(UNREADABLE_REASON.image_only).toBe(
      "Part of this row is a picture, and Turva does not read text from pictures, so it cannot read the row whole.",
    );
  });
});

describe("decisionText", () => {
  it("says a linked row was imported into the hazard already in the log", () => {
    expect(decisionText(entry("linked", { hazard: "HAZ-002" }))).toBe(
      "Imported into pre-existing HAZ-002, already in the hazard log.",
    );
  });
});

describe("tableReadText", () => {
  const reading = (locator: Record<string, unknown>) => ({
    ...SAMPLE_EXTRACTION,
    table: { ...SAMPLE_EXTRACTION.table, locator },
  });

  it.each([
    [1, "1st"],
    [2, "2nd"],
    [3, "3rd"],
    [6, "6th"],
    [11, "11th"],
    [12, "12th"],
    [13, "13th"],
    [21, "21st"],
    [22, "22nd"],
    [103, "103rd"],
    [111, "111th"],
  ])("counts Word table %i as the %s, never as a caption number", (table, counted) => {
    expect(tableReadText(reading({ table }))).toBe(
      `The ${counted} table in the Word document was read.`,
    );
  });

  it("names every table of a log that runs over several", () => {
    expect(tableReadText(reading({ tables: [6, 7] }))).toBe(
      "The 6th and 7th tables in the Word document were read.",
    );
  });

  it("names the pages of a PDF table", () => {
    expect(tableReadText(reading({ pages: [5, 7, 8, 9], tables: [11, 13, 15, 17, 19] }))).toBe(
      "The table on pages 5, 7, 8 and 9 of the PDF was read.",
    );
    expect(tableReadText(reading({ pages: [2], tables: [1] }))).toBe(
      "The table on page 2 of the PDF was read.",
    );
  });

  it("says nothing when no table was read", () => {
    expect(tableReadText(reading({}))).toBe("");
  });
});

describe("readingSummary", () => {
  // The summary in words, with each bold part kept as plain text.
  const words = (locator: Record<string, unknown>, unreadable = SAMPLE_EXTRACTION.unreadable) =>
    readingSummary({
      ...SAMPLE_EXTRACTION,
      table: { ...SAMPLE_EXTRACTION.table, locator },
      unreadable,
      counts: {
        ...SAMPLE_EXTRACTION.counts,
        rows_seen: SAMPLE_EXTRACTION.candidates.length + unreadable.length,
        unreadable: unreadable.length,
      },
    })
      .map((part) => (typeof part === "string" ? part : part.bold))
      .join("");

  it("counts the rows of one Word table", () => {
    expect(words({ table: 6 })).toBe(
      "The supplier's table has 3 rows. Turva copied 2 and could not copy 1.",
    );
  });

  it("counts the rows of a log split over several tables together", () => {
    expect(words({ tables: [6, 7] }, [])).toBe(
      "Together, the supplier's tables have 2 rows, and Turva copied every one.",
    );
  });

  it("speaks of a PDF table as one, however many pages it runs over", () => {
    expect(words({ pages: [5, 7], tables: [11, 13] }, [])).toBe(
      "The supplier's table has 2 rows, and Turva copied every one.",
    );
  });

  it("counts the rows of the supplier's table when the reading does not say which was read", () => {
    expect(words({}, [])).toBe("The supplier's table has 2 rows, and Turva copied every one.");
  });
});
