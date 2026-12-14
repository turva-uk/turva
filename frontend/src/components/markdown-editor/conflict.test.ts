/**
 * compareVersions: what each person changed when a save meets a newer
 * version. The tests are written to the rules in `conflict.ts`, not to the
 * code: nothing is dropped without a decision, an edit only one side made
 * is never a clash, and the same edit made twice is never a clash.
 */

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { OpenedBlock, SaveEntry } from "./blocks";
import { DocumentIntegrityError } from "./blocks";
import { alignBlocks, compareVersions, MAX_ALIGNMENT, type Stretch } from "./conflict";

/** A version's blocks, numbered by position, each hashed by its text. */
function version(texts: readonly string[]): OpenedBlock[] {
  return texts.map((text, id) => ({
    id,
    kind: "paragraph",
    text,
    sha256: `hash of ${text}`,
    structure: [],
    editable: true,
  }));
}

function keep(block: OpenedBlock | undefined): SaveEntry {
  if (!block) throw new Error("No such block");

  return { kept: block.id, hash: block.sha256 };
}

function write(text: string): SaveEntry {
  return { text, structure: [] };
}

function kinds(stretches: readonly Stretch[]): string[] {
  return stretches.map((stretch) => stretch.kind);
}

const OPENED = version(["Title", "First part.", "Second part.", "Third part."]);

describe("compareVersions, by case", () => {
  it("marks a part only the draft changed as mine", () => {
    const sent = [
      keep(OPENED[0]),
      write("First part, mine."),
      keep(OPENED[2]),
      keep(OPENED[3]),
    ];

    const stretches = compareVersions(OPENED, sent, OPENED);

    expect(kinds(stretches)).toEqual(["unchanged", "mine", "unchanged", "unchanged"]);
    expect(stretches[1]?.mine).toEqual([write("First part, mine.")]);
  });

  it("marks a part only the newer version changed as theirs, with its author", () => {
    const latest = version(["Title", "First part.", "Second part, theirs.", "Third part."]);

    const stretches = compareVersions(OPENED, OPENED.map(keep), latest, [null, null, 0, null]);

    expect(kinds(stretches)).toEqual(["unchanged", "unchanged", "theirs", "unchanged"]);
    expect(stretches[2]?.theirs.map((block) => block.text)).toEqual(["Second part, theirs."]);
    expect(stretches[2]?.authors).toEqual([0]);
  });

  it("keeps changes on each side in different places apart", () => {
    const sent = [
      keep(OPENED[0]),
      write("First part, mine."),
      keep(OPENED[2]),
      keep(OPENED[3]),
    ];
    const latest = version(["Title", "First part.", "Second part.", "Third part, theirs."]);

    expect(kinds(compareVersions(OPENED, sent, latest))).toEqual([
      "unchanged",
      "mine",
      "unchanged",
      "theirs",
    ]);
  });

  it("calls the same part changed differently on both sides a clash", () => {
    const sent = [
      keep(OPENED[0]),
      write("First part, mine."),
      keep(OPENED[2]),
      keep(OPENED[3]),
    ];
    const latest = version(["Title", "First part, theirs.", "Second part.", "Third part."]);

    const stretches = compareVersions(OPENED, sent, latest);

    expect(kinds(stretches)).toEqual(["unchanged", "clash", "unchanged", "unchanged"]);
    expect(stretches[1]?.opened.map((block) => block.text)).toEqual(["First part."]);
    expect(stretches[1]?.mine).toEqual([write("First part, mine.")]);
    expect(stretches[1]?.theirs.map((block) => block.text)).toEqual(["First part, theirs."]);
  });

  it("calls the same change made on both sides the same, not a clash", () => {
    const sent = [
      keep(OPENED[0]),
      write("First part, agreed."),
      keep(OPENED[2]),
      keep(OPENED[3]),
    ];
    const latest = version(["Title", "First part, agreed.", "Second part.", "Third part."]);

    expect(kinds(compareVersions(OPENED, sent, latest))).toEqual([
      "unchanged",
      "same",
      "unchanged",
      "unchanged",
    ]);
  });

  it("calls the same change the same whatever line endings the editor hands back", () => {
    const opened = version(["One.", "Two\r\nlines."]);
    const latest = version(["One.", "Changed\r\nlines."]);

    expect(
      kinds(compareVersions(opened, [keep(opened[0]), write("Changed\nlines.")], latest)),
    ).toEqual(["unchanged", "same"]);
  });

  it("calls a part deleted on one side and changed on the other a clash", () => {
    const sent = [keep(OPENED[0]), keep(OPENED[2]), keep(OPENED[3])];
    const latest = version(["Title", "First part, theirs.", "Second part.", "Third part."]);

    const stretches = compareVersions(OPENED, sent, latest);

    expect(kinds(stretches)).toEqual(["unchanged", "clash", "unchanged", "unchanged"]);
    expect(stretches[1]?.mine).toEqual([]);
  });

  it("calls parts added at the same place by both a clash, since their order is a choice", () => {
    const sent = [keep(OPENED[0]), write("Mine, new."), ...OPENED.slice(1).map(keep)];
    const latest = version([
      "Title",
      "Theirs, new.",
      "First part.",
      "Second part.",
      "Third part.",
    ]);

    expect(kinds(compareVersions(OPENED, sent, latest))).toEqual([
      "unchanged",
      "clash",
      "unchanged",
      "unchanged",
      "unchanged",
    ]);
  });

  it("marks a locked part the other person changed as theirs", () => {
    const opened = OPENED.map((block, index) =>
      index === 2 ? { ...block, editable: false } : block,
    );
    const latest = version([
      "Title",
      "First part.",
      "Second part, in Markdown.",
      "Third part.",
    ]);

    expect(kinds(compareVersions(opened, opened.map(keep), latest))[2]).toBe("theirs");
  });

  it("matches by content when a part added at the top renumbers every part", () => {
    const latest = version([
      "New opening.",
      "Title",
      "First part.",
      "Second part.",
      "Third part.",
    ]);

    const stretches = compareVersions(OPENED, OPENED.map(keep), latest);

    expect(kinds(stretches)).toEqual([
      "theirs",
      "unchanged",
      "unchanged",
      "unchanged",
      "unchanged",
    ]);
  });

  it("matches a repeated part to the copy the draft kept, so the same edit is no clash", () => {
    // Three equal parts: both people added a part at the top and changed
    // the last. Matching against every opened part would pair the newer
    // version with the first copy, which the draft did not keep.
    const opened = version(["Not applicable.", "Not applicable.", "Not applicable."]);
    const sent = [
      write("New opening."),
      keep(opened[0]),
      keep(opened[1]),
      write("Now applies."),
    ];
    const latest = version([
      "New opening.",
      "Not applicable.",
      "Not applicable.",
      "Now applies.",
    ]);

    expect(kinds(compareVersions(opened, sent, latest))).toEqual([
      "same",
      "unchanged",
      "unchanged",
      "same",
    ]);
  });

  it("pairs the kept copy of a repeated part with the copy in the same place", () => {
    // The draft deleted the first of two equal parts. Unchanged on the other
    // side, the comparison must give the draft back, with no clash.
    const opened = version(["Not applicable.", "Not applicable."]);

    expect(kinds(compareVersions(opened, [keep(opened[1])], opened))).toEqual([
      "mine",
      "unchanged",
    ]);
  });

  it("refuses a draft that keeps a block the opened version does not hold", () => {
    expect(() =>
      compareVersions(OPENED, [{ kept: 9, hash: "hash of nothing" }], OPENED),
    ).toThrow(DocumentIntegrityError);
  });

  it("refuses a draft whose kept hash is not the opened block's", () => {
    expect(() =>
      compareVersions(OPENED, [{ kept: 0, hash: "hash of something else" }], OPENED),
    ).toThrow(DocumentIntegrityError);
  });

  it("refuses a draft that keeps blocks out of order", () => {
    expect(() => compareVersions(OPENED, [keep(OPENED[1]), keep(OPENED[0])], OPENED)).toThrow(
      DocumentIntegrityError,
    );
  });
});

describe("alignBlocks, step for step with align_blocks() on the server", () => {
  it("pairs by content when a part is added at the top", () => {
    expect(alignBlocks(["a", "b", "c"], ["new", "a", "b", "c"])).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
  });

  it("leaves a changed part unpaired", () => {
    expect(alignBlocks(["a", "b", "c"], ["a", "B", "c"])).toEqual([
      [0, 0],
      [2, 2],
    ]);
  });

  it("pairs repeated parts in order", () => {
    expect(alignBlocks(["x", "a", "x"], ["x", "x"])).toEqual([
      [0, 0],
      [2, 1],
    ]);
  });

  // The same tie as test_a_tie_skips_an_earlier_part_before_a_later_one in
  // app/safetyfiles/tests/test_blocks.py: both must choose "b".
  it("breaks a tie as the server does, skipping an earlier part first", () => {
    expect(alignBlocks(["a", "b"], ["b", "a"])).toEqual([[1, 0]]);
  });

  // Each answer is what align_blocks() in app/safetyfiles/blocks.py gives
  // for the same two lists, so a part the server names is the part marked.
  it.each([
    [["a", "b"], ["b", "a"], [[1, 0]]],
    [
      ["x", "a", "x"],
      ["x", "x"],
      [
        [0, 0],
        [2, 1],
      ],
    ],
    [
      ["a", "b", "c"],
      ["new", "a", "b", "c"],
      [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    ],
    [
      ["a", "b", "a", "c"],
      ["c", "a", "b", "b", "a"],
      [
        [0, 1],
        [1, 2],
        [2, 4],
      ],
    ],
  ])("pairs %j with %j as the server does", (before, after, pairs) => {
    expect(alignBlocks(before, after)).toEqual(pairs);
  });

  it("refuses two versions too different to compare", () => {
    const side = Math.ceil(Math.sqrt(MAX_ALIGNMENT)) + 1;
    const before = Array.from({ length: side }, (_, index) => `b${String(index)}`);
    const after = Array.from({ length: side }, (_, index) => `a${String(index)}`);

    expect(() => alignBlocks(before, after)).toThrow(DocumentIntegrityError);
  });

  it("pairs only equal blocks, in order, as many as a longest common run holds", () => {
    const hashes = fc.array(fc.constantFrom("a", "b", "c", "d"), { maxLength: 12 });

    fc.assert(
      fc.property(hashes, hashes, (before, after) => {
        const pairs = alignBlocks(before, after);

        expect(pairs.every(([i, j]) => before[i] === after[j])).toBe(true);
        expect(
          pairs.every(([i, j], index) => {
            const next = pairs[index + 1];

            return !next || (i < next[0] && j < next[1]);
          }),
        ).toBe(true);
        expect(pairs).toHaveLength(longestCommonRun(before, after));
      }),
      { numRuns: 300 },
    );
  });
});

/** The length of a longest common run, worked out the plain way. */
function longestCommonRun(before: readonly string[], after: readonly string[]): number {
  let previous = new Array<number>(after.length + 1).fill(0);

  for (const item of before) {
    const current = [0];

    after.forEach((other, j) => {
      current.push(
        item === other
          ? (previous[j] ?? 0) + 1
          : Math.max(previous[j + 1] ?? 0, current[j] ?? 0),
      );
    });
    previous = current;
  }

  return previous[after.length] ?? 0;
}

// ------------------------------------------------------------ the properties

/** What one side does to a block: keep it, delete it, or replace its text. */
type Step = { op: "keep" } | { op: "delete" } | { op: "replace"; text: string };

/** One side's edit: a step for each opened block, and text added before it. */
interface Edit {
  steps: Step[];
  added: (string | null)[];
}

const words = fc.constantFrom("alpha", "beta", "gamma", "delta", "epsilon", "zeta");
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: fc.constant<Step>({ op: "keep" }) },
  { weight: 1, arbitrary: fc.constant<Step>({ op: "delete" }) },
  {
    weight: 1,
    arbitrary: words.map<Step>((text) => ({ op: "replace", text: `${text}, changed` })),
  },
);

function editOf(length: number): fc.Arbitrary<Edit> {
  return fc.record({
    steps: fc.array(step, { minLength: length, maxLength: length }),
    added: fc.array(
      fc.option(
        words.map((text) => `${text}, added`),
        { freq: 4 },
      ),
      {
        minLength: length + 1,
        maxLength: length + 1,
      },
    ),
  });
}

/** The draft's entries after an edit, as `buildSave()` would send them. */
function draftOf(opened: readonly OpenedBlock[], edit: Edit): SaveEntry[] {
  const entries: SaveEntry[] = [];

  opened.forEach((block, index) => {
    const added = edit.added[index];
    const change = edit.steps[index];

    if (added) entries.push(write(added));
    if (change?.op === "keep") entries.push(keep(block));
    if (change?.op === "replace") entries.push(write(change.text));
  });

  const last = edit.added[opened.length];

  if (last) entries.push(write(last));

  return entries;
}

/** The newer version's blocks after the same kind of edit. */
function latestOf(opened: readonly OpenedBlock[], edit: Edit): OpenedBlock[] {
  return version(
    draftOf(opened, edit).map((entry) =>
      "kept" in entry ? (opened[entry.kept]?.text ?? "") : entry.text,
    ),
  );
}

// Few words, so a document often repeats a part, as a real one does with
// two "Not applicable." paragraphs: matching must cope with equal hashes.
const openedTexts = fc.array(fc.constantFrom("alpha.", "beta.", "gamma."), { maxLength: 6 });

/** An opened version, and an edit on each side of it. */
const scenario = openedTexts.chain((texts) =>
  fc.tuple(fc.constant(version(texts)), editOf(texts.length), editOf(texts.length)),
);

function every(stretches: readonly Stretch[], side: "opened" | "mine" | "theirs") {
  return stretches.flatMap((stretch) => stretch[side] as readonly unknown[]);
}

describe("compareVersions, as properties", () => {
  it("puts every block of each version, and every entry of the draft, in exactly one stretch", () => {
    fc.assert(
      fc.property(scenario, ([opened, mine, theirs]) => {
        const sent = draftOf(opened, mine);
        const latest = latestOf(opened, theirs);

        const stretches = compareVersions(opened, sent, latest);

        expect(every(stretches, "opened")).toEqual(opened);
        expect(every(stretches, "mine")).toEqual(sent);
        expect(every(stretches, "theirs")).toEqual(latest);
      }),
      { numRuns: 400 },
    );
  });

  it("gives the draft exactly, with no clash, when the newer version is the opened one", () => {
    fc.assert(
      fc.property(scenario, ([opened, mine]) => {
        const sent = draftOf(opened, mine);

        const stretches = compareVersions(opened, sent, opened);

        expect(kinds(stretches)).not.toContain("clash");
        expect(kinds(stretches)).not.toContain("theirs");
        expect(every(stretches, "mine")).toEqual(sent);
      }),
      { numRuns: 400 },
    );
  });

  it("gives the newer version exactly, with no clash, when the draft kept everything", () => {
    fc.assert(
      fc.property(scenario, ([opened, , theirs]) => {
        const latest = latestOf(opened, theirs);

        const stretches = compareVersions(opened, opened.map(keep), latest);

        expect(kinds(stretches)).not.toContain("clash");
        expect(kinds(stretches)).not.toContain("mine");
        expect(every(stretches, "theirs")).toEqual(latest);
      }),
      { numRuns: 400 },
    );
  });

  it("never shows either person's change as unchanged", () => {
    fc.assert(
      fc.property(scenario, ([opened, mine, theirs]) => {
        const sent = draftOf(opened, mine);
        const latest = latestOf(opened, theirs);
        const theyChanged =
          latest.map((block) => block.sha256).join("\n") !==
          opened.map((block) => block.sha256).join("\n");
        const iChanged =
          sent.some((entry, index) => !("kept" in entry) || entry.kept !== index) ||
          sent.length !== opened.length;

        const found = kinds(compareVersions(opened, sent, latest));

        expect(found.some((kind) => ["theirs", "same", "clash"].includes(kind))).toBe(
          theyChanged,
        );
        expect(found.some((kind) => ["mine", "same", "clash"].includes(kind))).toBe(iChanged);
      }),
      { numRuns: 400 },
    );
  });

  it("never calls the same edit made on both sides a clash", () => {
    fc.assert(
      fc.property(scenario, ([opened, edit]) => {
        const stretches = compareVersions(
          opened,
          draftOf(opened, edit),
          latestOf(opened, edit),
        );

        expect(kinds(stretches)).not.toContain("clash");
        expect(kinds(stretches)).not.toContain("mine");
        expect(kinds(stretches)).not.toContain("theirs");
      }),
      { numRuns: 400 },
    );
  });
});
