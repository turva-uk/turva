/**
 * The go or no-go measurement.
 *
 * How much of a real safety file opens as formatted text, and how much is
 * locked, and why. It is counted over the three template documents, the
 * demo's documents and the demo's hazard and mitigation narratives, using
 * the blocks the server recorded for each. A narrative opens part by part,
 * as a document does, so the two are counted the same way.
 *
 * There is no pass mark here. The counts are kept in
 * `fixtures/measurement.json` so a change that locks more, or opens more,
 * shows as a difference someone has to read. To record them again after a
 * deliberate change, run this file with `UPDATE_RECORDS=1`.
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { classifyBlocks, type OpenedBlock } from "./blocks";

const CORPUS = path.resolve(__dirname, "fixtures");
const RECORD = path.join(CORPUS, "measurement.json");
const FOLDERS = ["templates", "demo"];

interface Tally {
  editable: number;
  locked: number;
}

interface DocumentMeasure {
  blocks: number;
  editable: number;
  locked: number;
  /** Editable and locked blocks of each kind the server names. */
  kinds: Record<string, Tally>;
  /** How many blocks are locked for each reason. */
  lockedBecause: Record<string, number>;
  /** Each locked block, so the count can be traced to the text. */
  lockedBlocks: { id: number; kind: string; reason: string }[];
}

interface Measurement {
  documents: Record<string, DocumentMeasure>;
  narratives: Record<string, DocumentMeasure>;
  totals: { documents: Tally; narratives: Tally };
}

function documents(): string[] {
  return FOLDERS.flatMap((folder) =>
    readdirSync(path.join(CORPUS, folder))
      .filter((name) => name.endsWith(".blocks.json"))
      .map((name) => `${folder}/${name.slice(0, -".blocks.json".length)}`)
      .sort(),
  );
}

function sorted<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
}

function measureDocument(sample: string): DocumentMeasure {
  const blocks = JSON.parse(
    readFileSync(path.join(CORPUS, `${sample}.blocks.json`), "utf8"),
  ) as OpenedBlock[];

  return measureBlocks(blocks);
}

/** How the blocks of one document or narrative open: editable or locked, and why. */
function measureBlocks(blocks: OpenedBlock[]): DocumentMeasure {
  const measure: DocumentMeasure = {
    blocks: blocks.length,
    editable: 0,
    locked: 0,
    kinds: {},
    lockedBecause: {},
    lockedBlocks: [],
  };

  for (const each of classifyBlocks(blocks)) {
    const kind = (measure.kinds[each.block.kind] ??= { editable: 0, locked: 0 });

    if (each.editable) {
      measure.editable += 1;
      kind.editable += 1;
      continue;
    }

    const reason = each.reason ?? "no reason was given";

    measure.locked += 1;
    kind.locked += 1;
    measure.lockedBecause[reason] = (measure.lockedBecause[reason] ?? 0) + 1;
    measure.lockedBlocks.push({ id: each.block.id, kind: each.block.kind, reason });
  }

  return {
    ...measure,
    kinds: sorted(measure.kinds),
    lockedBecause: sorted(measure.lockedBecause),
  };
}

function measure(): Measurement {
  const measured: Measurement = {
    documents: {},
    narratives: {},
    totals: { documents: { editable: 0, locked: 0 }, narratives: { editable: 0, locked: 0 } },
  };
  const narratives = JSON.parse(
    readFileSync(path.join(CORPUS, "demo", "narratives.json"), "utf8"),
  ) as { id: string; body: string; blocks: OpenedBlock[] }[];

  for (const sample of documents()) {
    const document = measureDocument(sample);

    measured.documents[sample] = document;
    measured.totals.documents.editable += document.editable;
    measured.totals.documents.locked += document.locked;
  }
  for (const narrative of narratives) {
    const parts = measureBlocks(narrative.blocks);

    measured.narratives[narrative.id] = parts;
    measured.totals.narratives.editable += parts.editable;
    measured.totals.narratives.locked += parts.locked;
  }

  return measured;
}

describe("the go or no-go measurement", () => {
  const measured = measure();

  it("is the one recorded", () => {
    const report = `${JSON.stringify(measured, null, 2)}\n`;

    if (process.env["UPDATE_RECORDS"] === "1") writeFileSync(RECORD, report);

    expect(report).toBe(readFileSync(RECORD, "utf8"));
  });

  it("covers the three template documents, the demo's documents and its narratives", () => {
    const names = Object.keys(measured.documents);

    expect(names.filter((name) => name.startsWith("templates/"))).toHaveLength(3);
    expect(names.filter((name) => name.startsWith("demo/")).length).toBeGreaterThan(0);
    expect(Object.keys(measured.narratives).length).toBeGreaterThan(0);
  });

  it("gives every locked block a reason, and counts every block once", () => {
    for (const [name, document] of Object.entries({
      ...measured.documents,
      ...measured.narratives,
    })) {
      const byKind = Object.values(document.kinds);

      expect(document.editable + document.locked, name).toBe(document.blocks);
      expect(
        byKind.reduce((sum, kind) => sum + kind.editable, 0),
        name,
      ).toBe(document.editable);
      expect(
        byKind.reduce((sum, kind) => sum + kind.locked, 0),
        name,
      ).toBe(document.locked);
      expect(document.lockedBlocks, name).toHaveLength(document.locked);
      expect(
        Object.values(document.lockedBecause).reduce((sum, count) => sum + count, 0),
        name,
      ).toBe(document.locked);
    }
  });
});
