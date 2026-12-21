import { describe, expect, it } from "vitest";

import { SAMPLE_DOCUMENT_BLOCKS } from "@/components/markdown-editor/sampleDocument";

import {
  REFUSED_NARRATIVE_READING,
  RICH_NARRATIVE_READING,
  NO_NARRATIVE_READING,
} from "@/test/safetyFile";

import {
  hasNarrative,
  narrativePartsOf,
  narrativeReadingOf,
  UNREADABLE_NARRATIVE,
  UNREADABLE_NARRATIVE_READING,
} from "./narrative";

describe("narrativePartsOf", () => {
  it("keeps parts in the shape Turva sends", () => {
    const parts = { blocks: [...SAMPLE_DOCUMENT_BLOCKS], unavailable: null };

    expect(narrativePartsOf(parts)).toEqual(parts);
  });

  it("keeps the file's site settings, so the editor reads and makes what its site shows", () => {
    // Found in the walk through on 21 December 2026: without them, a new
    // file's narrative had no underline or strikethrough, and opened
    // `!!! note` locked, as an older file's does.
    const parts = {
      blocks: [...SAMPLE_DOCUMENT_BLOCKS],
      unavailable: null,
      marks: true,
      callouts: false,
    };

    expect(narrativePartsOf(parts)).toEqual(parts);
  });

  it("keeps the site settings when the narrative cannot be opened", () => {
    const parts = { blocks: null, unavailable: "Too large.", marks: false, callouts: true };

    expect(narrativePartsOf(parts)).toEqual(parts);
  });

  it.each([
    ["text", { marks: "yes", callouts: "no" }],
    ["null", { marks: null, callouts: null }],
  ])(
    "leaves out site settings sent as %s, so the editor takes an older file's",
    (_name, settings) => {
      expect(narrativePartsOf({ blocks: [], unavailable: null, ...settings })).toEqual({
        blocks: [],
        unavailable: null,
      });
    },
  );

  it("keeps an empty narrative's parts, for a record with none", () => {
    expect(narrativePartsOf({ blocks: [], unavailable: null })).toEqual({
      blocks: [],
      unavailable: null,
    });
  });

  it("keeps the server's reason when it cannot open the narrative", () => {
    expect(narrativePartsOf({ blocks: null, unavailable: "Too large." })).toEqual({
      blocks: null,
      unavailable: "Too large.",
    });
  });

  it.each([
    ["nothing", undefined],
    ["null, as a reader is sent", null],
    ["a list", []],
    ["no parts and no reason", { blocks: null, unavailable: null }],
    ["an empty reason", { blocks: null, unavailable: "" }],
    ["parts with a reason", { blocks: [], unavailable: "Too large." }],
    [
      "a part with no hash",
      { blocks: [{ ...SAMPLE_DOCUMENT_BLOCKS[0], sha256: 1 }], unavailable: null },
    ],
    [
      "a part with no id",
      { blocks: [{ ...SAMPLE_DOCUMENT_BLOCKS[0], id: "0" }], unavailable: null },
    ],
    [
      "a part not marked editable or locked",
      { blocks: [{ ...SAMPLE_DOCUMENT_BLOCKS[0], editable: "yes" }], unavailable: null },
    ],
  ])("opens %s read-only, never as a guess", (_name, value) => {
    expect(narrativePartsOf(value)).toEqual({
      blocks: null,
      unavailable: UNREADABLE_NARRATIVE,
    });
  });
});

describe("narrativeReadingOf", () => {
  it("keeps a reading in the shape Turva sends", () => {
    expect(narrativeReadingOf(RICH_NARRATIVE_READING)).toEqual(RICH_NARRATIVE_READING);
  });

  it("keeps the server's reason, and the source as text, when it cannot draw the narrative", () => {
    expect(narrativeReadingOf(REFUSED_NARRATIVE_READING)).toEqual(REFUSED_NARRATIVE_READING);
  });

  it.each([
    ["nothing, as an older server sends", undefined],
    ["null", null],
    ["a list", []],
    ["drawable with no count of what is left out", { available: true, blocks: [] }],
    ["a count that is not a whole number", { available: true, blocks: [], unsupported: 1.5 }],
    ["nodes that are not objects", { available: true, blocks: ["text"], unsupported: 0 }],
    ["a refusal with no reason", { available: false, message: "No.", blocks: [] }],
    [
      "an availability that is not true or false",
      { available: "yes", blocks: [], unsupported: 0 },
    ],
  ])("shows %s as a narrative that cannot be drawn, never as an empty one", (_, value) => {
    expect(narrativeReadingOf(value)).toEqual({
      available: false,
      reason: "unreadable",
      message: UNREADABLE_NARRATIVE_READING,
      blocks: [],
      unsupported: 0,
    });
  });
});

describe("hasNarrative", () => {
  it("shows a narrative with something to draw", () => {
    expect(hasNarrative(RICH_NARRATIVE_READING)).toBe(true);
  });

  it("shows a narrative that cannot be drawn, so the reason is seen", () => {
    expect(hasNarrative(REFUSED_NARRATIVE_READING)).toBe(true);
    expect(hasNarrative(narrativeReadingOf(undefined))).toBe(true);
  });

  it("shows no section for an empty narrative", () => {
    expect(hasNarrative(NO_NARRATIVE_READING)).toBe(false);
  });
});
