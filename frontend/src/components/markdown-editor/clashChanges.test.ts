/**
 * Tests for clashChanges: what differs between the newer version and the
 * person's version of a clash, word by word, for the "Changes" view.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  clashChanges,
  MAX_WORD_COMPARISONS,
  type ClashSide,
  wordChanges,
} from "./clashChanges";
import { structureOf } from "./structure";

function side(text: string, locked = false): ClashSide {
  return { text, structure: structureOf(text), locked };
}

/** The text a version reads as, put back together from the segments. */
function version(segments: ReturnType<typeof wordChanges>, kind: "newer" | "mine"): string {
  return segments
    .filter((segment) => segment.kind === "same" || segment.kind === kind)
    .map((segment) => segment.text)
    .join("");
}

describe("wordChanges", () => {
  it("marks the words only one version has", () => {
    expect(wordChanges("Three hazards remain open.", "Two hazards remain open.")).toEqual([
      { kind: "newer", text: "Three" },
      { kind: "mine", text: "Two" },
      { kind: "same", text: " hazards remain open." },
    ]);
  });

  it("joins neighbouring changed words into one change", () => {
    expect(
      wordChanges("Readings are checked daily.", "Readings are reviewed each week."),
    ).toEqual([
      { kind: "same", text: "Readings are " },
      { kind: "newer", text: "checked daily." },
      { kind: "mine", text: "reviewed each week." },
    ]);
  });

  it("gives each version back exactly, for any two texts", () => {
    const words = fc
      .array(fc.constantFrom("alpha", "beta", "gamma", "delta", " ", "  ", "\n"), {
        maxLength: 30,
      })
      .map((parts) => parts.join(""));

    fc.assert(
      fc.property(words, words, (newer, mine) => {
        const segments = wordChanges(newer, mine);

        expect(version(segments, "newer")).toBe(newer);
        expect(version(segments, "mine")).toBe(mine);
      }),
    );
  });

  it("marks a very long rewrite as all of one and all of the other", () => {
    const newer = Array.from({ length: 600 }, (_, index) => `n${String(index)}`).join(" ");
    const mine = Array.from({ length: 600 }, (_, index) => `m${String(index)}`).join(" ");

    expect(1199 * 1199).toBeGreaterThan(MAX_WORD_COMPARISONS);
    expect(wordChanges(newer, mine)).toEqual([
      { kind: "newer", text: newer },
      { kind: "mine", text: mine },
    ]);
  });
});

describe("clashChanges", () => {
  it("compares the text a reader sees, never the Markdown", () => {
    const [change] = clashChanges([side("Some **bold** words.")], [side("Some *bold* words.")]);

    expect(change).toEqual({
      kind: "words",
      segments: [{ kind: "same", text: "Some bold words." }],
    });
  });

  it("marks a table cell by cell", () => {
    const newer = "| Hazard | Owner |\n| --- | --- |\n| Wrong reading | Dr Patel |";
    const mine = "| Hazard | Owner |\n| --- | --- |\n| Wrong reading | Joseph Okafor |";

    const [change] = clashChanges([side(newer)], [side(mine)]);

    expect(change).toEqual({
      kind: "table",
      header: [[{ kind: "same", text: "Hazard" }], [{ kind: "same", text: "Owner" }]],
      rows: [
        [
          [{ kind: "same", text: "Wrong reading" }],
          [
            { kind: "newer", text: "Dr Patel" },
            { kind: "mine", text: "Joseph Okafor" },
          ],
        ],
      ],
    });
  });

  it("shows a locked part whole on each side", () => {
    const newer = side("<div>Newer.</div>", true);
    const mine = side("<div>Mine.</div>", true);

    expect(clashChanges([newer], [mine])).toEqual([{ kind: "whole", newer, mine }]);
  });

  it("shows a part only the server can read whole", () => {
    const mine: ClashSide = { text: "Raw *Markdown*.", structure: null, locked: false };

    expect(clashChanges([side("Newer.")], [mine])).toEqual([
      { kind: "whole", newer: side("Newer."), mine },
    ]);
  });

  it("pairs equal parts, and marks a part one version deleted as all in the other", () => {
    const changes = clashChanges([side("Same."), side("Theirs only.")], [side("Same.")]);

    expect(changes).toEqual([
      { kind: "words", segments: [{ kind: "same", text: "Same." }] },
      { kind: "words", segments: [{ kind: "newer", text: "Theirs only." }] },
    ]);
  });
});
