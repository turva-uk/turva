/**
 * The rules a conflict's save rests on: a carried-over change is sent as
 * it was, its kept parts must fit the newer version, and a comparison that
 * does not match the newer version is refused rather than shown.
 */

import { describe, expect, it } from "vitest";

import { buildSave, classifyBlocks, DocumentIntegrityError, type OpenedBlock } from "./blocks";
import { compareVersions } from "./conflict";
import { ClashNotShownError, conflictOpening, whoSaved } from "./conflictEditing";
import { SAMPLE_OKAFOR, SAMPLE_PATEL } from "./sampleConflict";
import { structureOf } from "./structure";

function version(texts: readonly string[]): OpenedBlock[] {
  return texts.map((text, id) => ({
    id,
    kind: "paragraph",
    text,
    sha256: `hash of ${text}`,
    structure: structureOf(text),
    editable: true,
  }));
}

const LATEST = classifyBlocks(version(["One.", "Two.", "Three."]));

describe("buildSave with a carried-over change", () => {
  it("sends the change's entries as they are", () => {
    const written = { text: "Two, mine.", structure: structureOf("Two, mine.") };

    const entries = buildSave(LATEST, {
      parts: [
        { id: 0, content: LATEST[0]?.content ?? undefined },
        { carried: { entries: [written], covers: [1] } },
        { id: 2, content: LATEST[2]?.content ?? undefined },
      ],
    });

    expect(entries[1]).toBe(written);
  });

  it("refuses a kept part whose hash is not the newer version's", () => {
    expect(() =>
      buildSave(LATEST, {
        parts: [{ carried: { entries: [{ kept: 0, hash: "hash of Other." }], covers: [0] } }],
      }),
    ).toThrow(DocumentIntegrityError);
  });

  it("refuses kept parts out of order", () => {
    expect(() =>
      buildSave(LATEST, {
        parts: [
          {
            carried: {
              entries: [
                { kept: 1, hash: "hash of Two." },
                { kept: 0, hash: "hash of One." },
              ],
              covers: [0, 1],
            },
          },
        ],
      }),
    ).toThrow(DocumentIntegrityError);
  });
});

describe("conflictOpening", () => {
  it("refuses a clash, so a conflict never opens half handled", () => {
    const opened = version(["One.", "Two.", "Three."]);
    const latest = version(["One.", "Two, theirs.", "Three."]);
    const stretches = compareVersions(
      opened,
      [
        { kept: 0, hash: "hash of One." },
        { text: "Two, mine.", structure: [] },
        { kept: 2, hash: "hash of Three." },
      ],
      latest,
    );

    expect(() => conflictOpening(classifyBlocks(latest), { stretches, changes: null })).toThrow(
      ClashNotShownError,
    );
  });

  it("refuses a comparison that does not cover the newer version", () => {
    const latest = version(["One.", "Two."]);

    expect(() =>
      conflictOpening(classifyBlocks(latest), {
        stretches: [
          {
            kind: "unchanged",
            opened: [],
            mine: [],
            theirs: latest.slice(0, 1),
            authors: [null],
          },
        ],
        changes: null,
      }),
    ).toThrow(DocumentIntegrityError);
  });
});

describe("whoSaved", () => {
  it("names one person once", () => {
    expect(whoSaved([SAMPLE_OKAFOR])).toBe(
      "Joseph Okafor saved a newer version while you were editing.",
    );
  });

  it("names several people, each once", () => {
    expect(whoSaved([SAMPLE_OKAFOR, SAMPLE_PATEL, SAMPLE_OKAFOR])).toBe(
      "Joseph Okafor and Dr Anita Patel saved newer versions while you were editing.",
    );
  });

  it("says somebody when no save is named", () => {
    expect(whoSaved([])).toBe("Somebody saved a newer version while you were editing.");
  });
});
