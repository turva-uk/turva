/**
 * The rules a conflict's save rests on: a carried-over change is sent as
 * it was, its kept parts must fit the newer version, and a comparison that
 * does not match the newer version is refused rather than shown.
 */

import { describe, expect, it } from "vitest";

import { buildSave, classifyBlocks, DocumentIntegrityError, type OpenedBlock } from "./blocks";
import { compareVersions } from "./conflict";
import { conflictOpening, whoSaved } from "./conflictEditing";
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
  it("opens a clash as a change to decide, with both versions", () => {
    const opened = version(["One.", "Two.", "Three."]);
    const latest = version(["One.", "Two, theirs.", "Three."]);
    const stretches = compareVersions(
      opened,
      [
        { kept: 0, hash: "hash of One." },
        { text: "Two, mine.", structure: structureOf("Two, mine.") },
        { kept: 2, hash: "hash of Three." },
      ],
      latest,
      [null, 0, null],
    );

    const opening = conflictOpening(classifyBlocks(latest), { stretches, changes: null });
    const [clash] = opening.carried;

    expect(opening.doc.content?.map((node) => node.type)).toEqual([
      "paragraph",
      "carriedChange",
      "paragraph",
    ]);
    expect(clash?.clash?.author).toBe(0);
    expect(clash?.clash?.newer.map((side) => side.text)).toEqual(["Two, theirs."]);
    expect(clash?.clash?.mine.map((side) => side.text)).toEqual(["Two, mine."]);
    expect(clash?.covers.map((each) => each.block.id)).toEqual([1]);
    expect(clash?.editable).toBe(true);
  });

  it("sends a kept part the newer version no longer has as its stored text", () => {
    // The person kept "Two." and changed "Three."; somebody else changed
    // both, so the clash covers both, and "Two." is gone from the newer version.
    const opened = version(["One.", "Two.", "Three.", "Four."]);
    const latest = version(["One.", "Two, theirs.", "Three, theirs.", "Four."]);
    const stretches = compareVersions(
      opened,
      [
        { kept: 0, hash: "hash of One." },
        { kept: 1, hash: "hash of Two." },
        { text: "Three, mine.", structure: structureOf("Three, mine.") },
        { kept: 3, hash: "hash of Four." },
      ],
      latest,
    );

    const [clash] = conflictOpening(classifyBlocks(latest), {
      stretches,
      changes: null,
    }).carried;

    expect(clash?.entries).toEqual([
      { text: "Two.", structure: structureOf("Two.") },
      { text: "Three, mine.", structure: structureOf("Three, mine.") },
    ]);
  });

  it("names a kept part the newer version still has by its id", () => {
    // Built by hand: a part both kept is usually an anchor, and lands in a
    // clash only when the alignment could not match it, as with a part moved.
    const opened = version(["One.", "Two.", "Three."]);
    const latest = version(["One.", "Two, theirs.", "Two."]);
    const [o0, o1, o2] = opened;
    const [l0, l1, l2] = latest;

    if (!o0 || !o1 || !o2 || !l0 || !l1 || !l2) throw new Error("Missing a block");

    const [clash] = conflictOpening(classifyBlocks(latest), {
      stretches: [
        {
          kind: "unchanged",
          opened: [o0],
          mine: [{ kept: 0, hash: o0.sha256 }],
          theirs: [l0],
          authors: [null],
        },
        {
          kind: "clash",
          opened: [o1, o2],
          mine: [
            { kept: 1, hash: o1.sha256 },
            { kept: 2, hash: o2.sha256 },
          ],
          theirs: [l1, l2],
          authors: [0, null],
        },
      ],
      changes: null,
    }).carried;

    expect(clash?.entries).toEqual([
      { kept: 2, hash: "hash of Two." },
      { text: "Three.", structure: structureOf("Three.") },
    ]);
  });

  it("names who deleted a part the person changed", () => {
    const opened = version(["One.", "Two.", "Three."]);
    const latest = version(["One.", "Three."]);
    const stretches = compareVersions(
      opened,
      [
        { kept: 0, hash: "hash of One." },
        { text: "Two, mine.", structure: structureOf("Two, mine.") },
        { kept: 2, hash: "hash of Three." },
      ],
      latest,
    );

    const [clash] = conflictOpening(classifyBlocks(latest), {
      stretches,
      changes: {
        commits: [],
        blocks: null,
        deleted: [{ id: 1, commit: 3 }],
        unavailable: null,
      },
    }).carried;

    expect(clash?.covers).toEqual([]);
    expect(clash?.clash?.author).toBe(3);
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

  it("gives somebody else's deletion the text of every part deleted", () => {
    const opened = version(["One.", "Two.", "Three.", "Four."]);
    const latest = version(["One.", "Four."]);
    const stretches = compareVersions(
      opened,
      opened.map((block) => ({ kept: block.id, hash: block.sha256 })),
      latest,
    );

    const { theirs } = conflictOpening(classifyBlocks(latest), { stretches, changes: null });

    expect(theirs).toEqual([
      { id: 0, author: null, deletion: true, deleted: ["Two.", "Three."] },
    ]);
  });

  it("refuses a deletion that deleted no part the person opened", () => {
    const latest = version(["One."]);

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
          { kind: "theirs", opened: [], mine: [], theirs: [], authors: [] },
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

  it("says you, not your own name, for your own save elsewhere", () => {
    const yours = { ...SAMPLE_PATEL, by_you: true };

    expect(whoSaved([yours])).toBe(
      "You saved a newer version elsewhere while you were editing.",
    );
    expect(whoSaved([yours, yours])).toBe(
      "You saved newer versions elsewhere while you were editing.",
    );
    expect(whoSaved([yours, SAMPLE_OKAFOR])).toBe(
      "Joseph Okafor and you saved newer versions while you were editing.",
    );
  });
});
