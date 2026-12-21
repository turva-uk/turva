/**
 * Callouts, read as a callout only where a safety file's own site draws one.
 *
 * `fixtures/callouts.json` is the server's reading of each sample, recorded
 * by `app/safetyfiles/tests/test_editor_corpus.py`, which fails when it is
 * out of date. A file made since 21 December 2026 has a site that draws no
 * callout, so `!!! note` is the words typed there: the browser must read
 * it as the server does, or a part the person sees one way would be
 * stored another.
 */

import { describe, expect, it } from "vitest";

import { buildSave, cardContent, classifyBlocks, type OpenedBlock } from "./blocks";
import records from "./fixtures/callouts.json";
import { normalised, structureOf, type StructureNode } from "./structure";

interface CalloutRecord {
  source: string;
  callouts: boolean;
  reading: StructureNode[];
}

const PLAIN = (records as CalloutRecord[]).filter((record) => !record.callouts);
const CALLOUT = '!!! note "Check the dose"\n    Before every fictional clinic.';

function opened(text: string, callouts: boolean): OpenedBlock {
  return {
    id: 0,
    kind: "admonition",
    text,
    sha256: "0".repeat(64),
    structure: structureOf(text, true, callouts),
    editable: true,
  };
}

describe("the browser's reading where the site draws no callout", () => {
  it.each(PLAIN.map((record) => [record.source, record] as const))(
    "reads %j as the server does",
    (_source, record) => {
      expect(normalised(structureOf(record.source, true, false))).toEqual(record.reading);
    },
  );

  it("reads a callout as one where the site draws them", () => {
    const [node] = structureOf(CALLOUT, true);

    expect(node?.type).toBe("admonition");
  });
});

describe("a callout in the editor", () => {
  it("opens as words where the site draws no callout", () => {
    const [classified] = classifyBlocks([opened(CALLOUT, false)], true, false);

    expect(classified?.editable).toBe(true);
  });

  it("stays locked where the site draws one", () => {
    const [classified] = classifyBlocks([opened(CALLOUT, true)], true, true);

    expect(classified?.editable).toBe(false);
  });

  it("is saved as the words the person sees", () => {
    const [classified] = classifyBlocks([opened(CALLOUT, false)], true, false);
    const content = classified?.content;

    if (!classified || !content) throw new Error("The callout did not open as words");

    const [entry] = buildSave([classified], {
      parts: [
        {
          id: 0,
          content: {
            ...content,
            content: [...(content.content ?? []), { type: "text", text: " Twice." }],
          },
        },
      ],
      marks: true,
      callouts: false,
    });

    expect(entry && "text" in entry).toBe(true);
    if (!entry || !("text" in entry)) return;
    // The first mark is stored as a character reference, so every reader,
    // whatever its settings, shows the words and never a box.
    expect(entry.text.startsWith("&#33;!! note")).toBe(true);
    expect(structureOf(entry.text, true, true)[0]?.type).toBe("paragraph");
  });

  it("is drawn on a card as words where the site draws no callout", () => {
    expect(cardContent(CALLOUT, true, false)).not.toBeNull();
    expect(cardContent(CALLOUT, true, true)).toBeNull();
  });
});
