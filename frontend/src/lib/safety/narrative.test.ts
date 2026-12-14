import { describe, expect, it } from "vitest";

import { SAMPLE_DOCUMENT_BLOCKS } from "@/components/markdown-editor/sampleDocument";

import { narrativePartsOf, UNREADABLE_NARRATIVE } from "./narrative";

describe("narrativePartsOf", () => {
  it("keeps parts in the shape Turva sends", () => {
    const parts = { blocks: [...SAMPLE_DOCUMENT_BLOCKS], unavailable: null };

    expect(narrativePartsOf(parts)).toEqual(parts);
  });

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
