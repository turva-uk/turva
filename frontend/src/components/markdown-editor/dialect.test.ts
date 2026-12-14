/**
 * The two dialects, tried on every example their specifications give.
 *
 * `fixtures/dialect/` holds every example of the CommonMark specification
 * and of the extension sections of GitHub's. The server records what each
 * of the file's two readers makes of each, and this suite records what
 * the editor's dialect does. A block opens as formatted text
 * only where the two agree, so each disagreement is a locked block by
 * proof, and not by a list someone has to remember to extend.
 *
 * To record the browser's readings again after a deliberate change, run
 * this file with `UPDATE_RECORDS=1`. A record is never changed to make a
 * test pass: the difference is read first.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { classifyBlocks, classifyField, type OpenedBlock } from "./blocks";
import { normalised, sameReading, structureOf, type StructureNode } from "./structure";

const DIALECT = path.resolve(__dirname, "fixtures", "dialect");
const SETS = ["commonmark", "gfm"];

interface Example {
  example: number;
  section: string;
  markdown: string;
}

interface ServerRecord {
  example: number;
  structure: StructureNode[] | null;
  blocks: OpenedBlock[] | null;
}

interface BrowserRecord {
  example: number;
  structure: StructureNode[] | null;
}

function read<T>(name: string): T[] {
  const parsed: unknown = JSON.parse(readFileSync(path.join(DIALECT, name), "utf8"));

  if (!Array.isArray(parsed)) throw new Error(`${name} is not a list`);

  return parsed as T[];
}

/** The browser's reading of one example, or null where it refuses. */
function browserReading(example: Example): BrowserRecord {
  try {
    return { example: example.example, structure: structureOf(example.markdown) };
  } catch {
    return { example: example.example, structure: null };
  }
}

/** A reading in normal form, or null where there is none. */
function nullable(structure: StructureNode[] | null | undefined): StructureNode[] | null {
  return structure ? normalised(structure) : null;
}

/** One record a line, as the server's are written, so a change shows as one line. */
function recordFile(records: object[]): string {
  return `[\n${records.map((record) => JSON.stringify(record)).join(",\n")}\n]\n`;
}

describe.each(SETS)("the %s examples", (name) => {
  const examples = read<Example>(`${name}.json`);
  const server = read<ServerRecord>(`${name}.server.json`);
  const site = read<BrowserRecord>(`${name}.site.json`);

  it("are read by the browser as recorded", () => {
    const readings = examples.map(browserReading);
    const file = path.join(DIALECT, `${name}.browser.json`);

    if (process.env["UPDATE_RECORDS"] === "1") writeFileSync(file, recordFile(readings));

    expect(recordFile(readings)).toBe(readFileSync(file, "utf8"));
  });

  it("are put in normal form as recorded, for the server's port to match", () => {
    // `app/safetyfiles/normal_form.py` is a port of `normalised()`. A save's
    // structures arrive in this form, so the server must write it exactly
    // as the browser does. Its tests read this record and compare.
    const browser = read<BrowserRecord>(`${name}.browser.json`);
    const records = server.map((record, index) => ({
      example: record.example,
      browser: nullable(browser[index]?.structure),
      server: nullable(record.structure),
    }));
    const file = path.join(DIALECT, `${name}.normal.json`);

    if (process.env["UPDATE_RECORDS"] === "1") writeFileSync(file, recordFile(records));

    expect(recordFile(records)).toBe(readFileSync(file, "utf8"));
  });

  it("have a record from each of the file's readers, in the same order", () => {
    const numbers = examples.map((example) => example.example);

    expect(server.map((record) => record.example)).toEqual(numbers);
    expect(site.map((record) => record.example)).toEqual(numbers);
  });

  it("open as formatted text only where the two dialects agree", () => {
    let opened = 0;
    let wholeExamples = 0;

    examples.forEach((example, index) => {
      const record = server[index];

      if (!record?.blocks) return;

      const classified = classifyBlocks(record.blocks);

      for (const each of classified) {
        if (!each.editable) continue;
        opened += 1;

        // The claim, checked apart from the code that makes it: the
        // browser's reading of an opened block is the server's.
        expect(
          sameReading(structureOf(each.block.text), each.block.structure),
          `${name} example ${String(example.example)}, block ${String(each.block.id)}`,
        ).toBe(true);
      }

      // Where every block opened, what the editor shows, block by block,
      // adds up to the whole document as the file's readers show it. The
      // editor never reads the whole text at once: its own dialect reads
      // "- one", a blank line and an indented "two" as one list item,
      // where the file's readers show a list and then a paragraph.
      if (classified.length > 0 && classified.every((each) => each.editable)) {
        wholeExamples += 1;
        expect(
          sameReading(
            classified.flatMap((each) => structureOf(each.block.text)),
            record.structure ?? [],
          ),
          `${name} example ${String(example.example)}`,
        ).toBe(true);
      }
    });

    // A check that opened nothing would pass the loop above with no proof.
    expect(opened).toBeGreaterThanOrEqual(FLOORS[name]?.blocks ?? Infinity);
    expect(wholeExamples).toBeGreaterThanOrEqual(FLOORS[name]?.examples ?? Infinity);
  }, 300_000);

  it("open as a formatted narrative only where every reader agrees", () => {
    // A narrative has no server reading to be held to as it opens, so the
    // browser decides alone. Here its verdicts are held to both of the
    // file's readers, over every example: Turva's own, and the site's.
    let opened = 0;

    examples.forEach((example, index) => {
      if (!classifyField(example.markdown).editable) return;
      opened += 1;

      const browser = structureOf(example.markdown);
      const where = `${name} example ${String(example.example)}`;

      expect(sameReading(browser, server[index]?.structure ?? []), `${where}, in Turva`).toBe(
        true,
      );
      expect(sameReading(browser, site[index]?.structure ?? []), `${where}, on the site`).toBe(
        true,
      );
    });

    expect(opened).toBeGreaterThanOrEqual(FLOORS[name]?.narratives ?? Infinity);
  }, 300_000);
});

/**
 * The least each set must open, so a check that locks everything fails.
 * Each is a little under what opens today: 334 blocks, 275 whole examples
 * and 68 narratives of CommonMark's, and 8, 5 and 1 of GitHub's.
 */
const FLOORS: Record<string, { blocks: number; examples: number; narratives: number }> = {
  commonmark: { blocks: 300, examples: 250, narratives: 60 },
  gfm: { blocks: 6, examples: 4, narratives: 1 },
};
