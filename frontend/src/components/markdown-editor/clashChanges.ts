/**
 * What differs between the newer version and the person's version of a
 * clash, word by word, for the "Changes" view.
 *
 * Words are compared as a reader reads them, from each block's structure,
 * never from its Markdown, so no Markdown is ever shown. A table is
 * compared cell by cell, so the marks sit inside the changed cells. A
 * locked part, or one only the server can read, is shown whole on each
 * side instead, as the reader shows it.
 *
 * No editor or React import: it is tested on its own.
 */

import { alignBlocks } from "./conflict";
import type { StructureNode } from "./structure";

/** A run of words, and which version holds it. */
export interface Segment {
  /** In both versions, only in the newer one, or only in the person's */
  kind: "same" | "newer" | "mine";
  text: string;
}

/** One block of either side of a clash, as the "Changes" view needs it. */
export interface ClashSide {
  /** The block's Markdown, for drawing it as the reader does */
  text: string;
  /** What a reader sees, or null when only the server can say */
  structure: readonly StructureNode[] | null;
  /** True for a locked part, which is shown whole */
  locked: boolean;
}

/** What differs between a block of the newer version and one of the person's. */
export type BlockChange =
  | { kind: "words"; segments: Segment[] }
  | { kind: "table"; header: Segment[][]; rows: Segment[][][] }
  /** Shown whole on each side: a locked part, or blocks too unlike to mark word by word */
  | { kind: "whole"; newer: ClashSide | null; mine: ClashSide | null };

/**
 * The most word pairs compared for one block. Past it, the block is marked
 * as all deleted and all added, which is still true, and the person can
 * read each version whole.
 */
export const MAX_WORD_COMPARISONS = 250_000;

/**
 * Compare the newer version's blocks of a clash with the person's.
 * Equal blocks pair first; the rest pair in order, and any left over is
 * all in one version.
 */
export function clashChanges(
  newer: readonly ClashSide[],
  mine: readonly ClashSide[],
): BlockChange[] {
  const changes: BlockChange[] = [];
  const anchors = alignBlocks(
    newer.map((side) => side.text),
    mine.map((side) => side.text),
  );
  let newerFrom = 0;
  let mineFrom = 0;

  for (const [newerAt, mineAt] of [...anchors, [newer.length, mine.length] as const]) {
    const newerGap = newer.slice(newerFrom, newerAt);
    const mineGap = mine.slice(mineFrom, mineAt);
    const paired = Math.max(newerGap.length, mineGap.length);

    for (let index = 0; index < paired; index += 1) {
      changes.push(blockChange(newerGap[index] ?? null, mineGap[index] ?? null));
    }

    const same = newer[newerAt];

    if (same) changes.push(blockChange(same, same));
    newerFrom = newerAt + 1;
    mineFrom = mineAt + 1;
  }

  return changes;
}

/** One pair of blocks, either of which may be missing. */
function blockChange(newer: ClashSide | null, mine: ClashSide | null): BlockChange {
  if (newer?.locked || mine?.locked || newer?.structure === null || mine?.structure === null) {
    return { kind: "whole", newer, mine };
  }

  const newerTable = newer ? tableOf(newer.structure ?? []) : null;
  const mineTable = mine ? tableOf(mine.structure ?? []) : null;

  if (newerTable || mineTable) {
    const columns = (newerTable ?? mineTable)?.header.length;

    if (
      (newer && !newerTable) ||
      (mine && !mineTable) ||
      (newerTable && mineTable && newerTable.header.length !== mineTable.header.length)
    ) {
      return { kind: "whole", newer, mine };
    }

    const empty = Array.from({ length: columns ?? 0 }, () => "");
    const rowCount = Math.max(newerTable?.rows.length ?? 0, mineTable?.rows.length ?? 0);

    return {
      kind: "table",
      header: (newerTable?.header ?? mineTable?.header ?? []).map((_, column) =>
        cellChange(newerTable?.header[column] ?? null, mineTable?.header[column] ?? null),
      ),
      rows: Array.from({ length: rowCount }, (_, row) =>
        empty.map((__, column) =>
          cellChange(
            newerTable ? (newerTable.rows[row]?.[column] ?? null) : null,
            mineTable ? (mineTable.rows[row]?.[column] ?? null) : null,
          ),
        ),
      ),
    };
  }

  return {
    kind: "words",
    segments: wordChanges(
      newer ? plainText(newer.structure ?? []) : "",
      mine ? plainText(mine.structure ?? []) : "",
    ),
  };
}

/** A cell that may be missing from one side: then it is all in the other. */
function cellChange(newer: string | null, mine: string | null): Segment[] {
  return wordChanges(newer ?? "", mine ?? "");
}

/**
 * The words of the newer text and the person's, marked as in both, only
 * in the newer, or only in the person's: a longest common run of words,
 * keeping the spaces between them.
 */
export function wordChanges(newer: string, mine: string): Segment[] {
  const before = tokens(newer);
  const after = tokens(mine);

  if (before.length * after.length > MAX_WORD_COMPARISONS) {
    return merged([
      { kind: "newer", text: newer },
      { kind: "mine", text: mine },
    ]);
  }

  const width = after.length + 1;
  const longest = new Uint32Array((before.length + 1) * width);
  const at = (i: number, j: number) => longest[i * width + j] ?? 0;

  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      longest[i * width + j] =
        before[i] === after[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }

  const segments: Segment[] = [];
  let i = 0;
  let j = 0;

  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      segments.push({ kind: "same", text: before[i] ?? "" });
      i += 1;
      j += 1;
    } else if (j >= after.length || (i < before.length && at(i + 1, j) >= at(i, j + 1))) {
      segments.push({ kind: "newer", text: before[i] ?? "" });
      i += 1;
    } else {
      segments.push({ kind: "mine", text: after[j] ?? "" });
      j += 1;
    }
  }

  return merged(segments);
}

/** Words and the spaces between them, each its own token. */
function tokens(text: string): string[] {
  return text.split(/(\s+)/).filter((token) => token !== "");
}

/**
 * Gather each changed run as the newer version's words, then the person's.
 * A space both versions share, between two changed words, goes into both,
 * so "two changed words" reads as one change, not three, and each version
 * still reads back exactly. A run only one version changed is left as it is.
 */
function merged(segments: readonly Segment[]): Segment[] {
  const joined: Segment[] = [];
  let run: Segment[] = [];
  let space = "";

  const push = (kind: Segment["kind"], text: string) => {
    if (text === "") return;

    const last = joined.at(-1);

    if (last?.kind === kind) last.text += text;
    else joined.push({ kind, text });
  };
  const flush = () => {
    const both =
      run.some((each) => each.kind === "newer") && run.some((each) => each.kind === "mine");

    if (both) {
      for (const kind of ["newer", "mine"] as const) {
        push(
          kind,
          run
            .filter((each) => each.kind === kind || each.kind === "same")
            .map((each) => each.text)
            .join(""),
        );
      }
    } else {
      for (const each of run) push(each.kind, each.text);
    }
    run = [];
  };

  for (const segment of segments) {
    if (segment.kind === "same" && run.length > 0 && /^\s+$/.test(segment.text)) {
      space += segment.text;
    } else if (segment.kind === "same") {
      flush();
      push("same", space + segment.text);
      space = "";
    } else {
      if (space !== "") run.push({ kind: "same", text: space });
      space = "";
      run.push(segment);
    }
  }
  flush();
  push("same", space);

  return joined;
}

/** The text a reader sees in some structure, with blocks on separate lines. */
export function plainText(nodes: readonly StructureNode[]): string {
  return nodes
    .map((node) => {
      if (typeof node["text"] === "string") return node["text"];

      const children = Array.isArray(node["children"])
        ? (node["children"] as StructureNode[])
        : [];
      const items = Array.isArray(node["items"]) ? (node["items"] as StructureNode[]) : [];

      return items.length > 0
        ? items.map((item) => plainText([item])).join("\n")
        : plainText(children);
    })
    .join("");
}

/** A block that is one table, as the text of its cells; otherwise null. */
function tableOf(
  structure: readonly StructureNode[],
): { header: string[]; rows: string[][] } | null {
  const [table] = structure;

  if (structure.length !== 1 || table?.type !== "table") return null;

  const cells = (cell: unknown) =>
    plainText(Array.isArray(cell) ? (cell as StructureNode[]) : []);
  const header = Array.isArray(table["header"])
    ? (table["header"] as unknown[]).map(cells)
    : [];
  const rows = Array.isArray(table["rows"])
    ? (table["rows"] as unknown[]).map((row) => (Array.isArray(row) ? row.map(cells) : []))
    : [];

  return { header, rows };
}
