/**
 * What each person changed, part by part, when a save meets a newer version.
 *
 * Three versions are compared: the one the person opened, their draft, and
 * the newer one somebody else saved. It is diff3 at the level of whole
 * blocks, the method version control has long used for three versions of a
 * text. The anchors are the opened blocks that the draft kept and the newer
 * version still holds unchanged: the blocks the draft kept, in order, are
 * matched with the newer version's. Between two anchors, each side has a
 * stretch, and the stretch says who changed it:
 *
 * - **mine**: only the draft changed it;
 * - **theirs**: only the newer version changed it;
 * - **same**: both changed it, alike;
 * - **clash**: both changed it, differently, so the person must decide;
 * - **unchanged**: nobody did.
 *
 * Nothing below a whole block is merged, as for saves, and nothing is
 * combined here: this only says what differs. The editor shows every
 * stretch, and the person decides each change (ADR 0009, ADR 0004).
 *
 * The draft needs no matching, since its entries name each kept block by
 * id. Only the newer version is matched, by content, because its blocks are
 * numbered by position. `alignBlocks()` matches the same way as
 * `align_blocks()` in `app/safetyfiles/blocks.py`, step for step, so the
 * server's "Changed by" names fall on the parts this comparison marks.
 *
 * No editor or React import: it is tested on its own.
 */

import { DocumentIntegrityError, type OpenedBlock, type SaveEntry, sameLines } from "./blocks";

/** Who changed a stretch of the document. */
export type StretchKind = "unchanged" | "mine" | "theirs" | "same" | "clash";

/** One stretch between two anchors, as each of the three versions has it. */
export interface Stretch {
  kind: StretchKind;
  /** The opened version's blocks in this stretch. */
  opened: OpenedBlock[];
  /** The draft's entries in this stretch, as they were sent. */
  mine: SaveEntry[];
  /** The newer version's blocks in this stretch. */
  theirs: OpenedBlock[];
  /**
   * For each of `theirs`, the index in `changed_since.commits` of the save
   * that last changed it, or null where it is as it was opened or the
   * server could not say.
   */
  authors: (number | null)[];
}

/**
 * The most comparisons `alignBlocks()` makes once the shared start and end
 * are set aside. The same as `MAX_ALIGNMENT` on the server.
 */
export const MAX_ALIGNMENT = 1_000_000;

/**
 * Compare the opened version, the draft and the newer version.
 *
 * @param opened - The blocks the person opened, as the server sent them.
 * @param sent - The entries of the save that met the newer version.
 * @param latest - The newer version's blocks, as the server sent them.
 * @param authors - For each of `latest`, the save that last changed it, from
 *   `changed_since.blocks`, or null where the server could not say.
 * @returns Every stretch, in document order. Every block of each version,
 *   and every entry of the draft, is in exactly one.
 * @throws DocumentIntegrityError - The draft does not fit the opened
 *   version, or too much changed to compare.
 */
export function compareVersions(
  opened: readonly OpenedBlock[],
  sent: readonly SaveEntry[],
  latest: readonly OpenedBlock[],
  authors: readonly (number | null)[] | null = null,
): Stretch[] {
  const keptAt = keptPositions(opened, sent);
  // Only a part the draft kept can be an anchor, so a match on one outranks
  // any number of others. Every other match still counts after that, so a
  // repeated part pairs with the copy in its own place, on either side.
  const anchors = alignBlocks(
    opened.map((block) => block.sha256),
    latest.map((block) => block.sha256),
    (index) => keptAt.has(index),
  ).filter(([openedIndex]) => keptAt.has(openedIndex));
  const stretches: Stretch[] = [];
  let openedFrom = 0;
  let mineFrom = 0;
  let theirsFrom = 0;

  for (const [openedIndex, latestIndex] of anchors) {
    const sentIndex = keptAt.get(openedIndex) ?? -1;

    push(
      stretches,
      stretchOf(
        opened.slice(openedFrom, openedIndex),
        sent.slice(mineFrom, sentIndex),
        latest.slice(theirsFrom, latestIndex),
        authorsOf(authors, theirsFrom, latestIndex),
      ),
    );
    push(stretches, {
      kind: "unchanged",
      opened: opened.slice(openedIndex, openedIndex + 1),
      mine: sent.slice(sentIndex, sentIndex + 1),
      theirs: latest.slice(latestIndex, latestIndex + 1),
      authors: authorsOf(authors, latestIndex, latestIndex + 1),
    });
    openedFrom = openedIndex + 1;
    mineFrom = sentIndex + 1;
    theirsFrom = latestIndex + 1;
  }

  push(
    stretches,
    stretchOf(
      opened.slice(openedFrom),
      sent.slice(mineFrom),
      latest.slice(theirsFrom),
      authorsOf(authors, theirsFrom, latest.length),
    ),
  );

  return stretches;
}

/**
 * Pair the blocks two versions share, by their hashes, in order: a longest
 * common run, so as many blocks as possible count as unchanged.
 *
 * The steps are those of `align_blocks()` on the server. First, blocks equal
 * at the start, then at the end, are paired. Between them, where more than
 * one longest run exists, the walk from the start takes a match when it is
 * part of a longest run, and otherwise skips a block of `before` before one
 * of `after`.
 *
 * @param anchor - Given, a match on a block of `before` it accepts outranks
 *   any number of other matches: the run holds as many of those as it can,
 *   then as many others. Only such a block is paired at the start or end
 *   without comparing, since pairing any other there could cost an anchor.
 *   Without it, every match counts the same, exactly as on the server.
 * @returns `[index in before, index in after]` for each shared block.
 * @throws DocumentIntegrityError - Too much changed between the two to compare.
 */
export function alignBlocks(
  before: readonly string[],
  after: readonly string[],
  anchor?: (index: number) => boolean,
): [number, number][] {
  const fixed = (index: number) => anchor?.(index) ?? true;
  let head = 0;

  while (
    head < before.length &&
    head < after.length &&
    before[head] === after[head] &&
    fixed(head)
  ) {
    head += 1;
  }

  let tail = 0;

  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail] &&
    fixed(before.length - 1 - tail)
  ) {
    tail += 1;
  }

  const middleBefore = before.slice(head, before.length - tail);
  const middleAfter = after.slice(head, after.length - tail);

  if (middleBefore.length * middleAfter.length > MAX_ALIGNMENT) {
    throw new DocumentIntegrityError("Too much of the document changed to compare its parts.");
  }

  // An anchor is worth more than every other match there could be together.
  const heavy = middleBefore.length + 1;
  const weights = middleBefore.map((_, index) =>
    anchor === undefined ? 1 : anchor(index + head) ? heavy : 1,
  );
  const pairs: [number, number][] = [];

  for (let index = 0; index < head; index += 1) pairs.push([index, index]);
  for (const [i, j] of longestRun(middleBefore, middleAfter, weights)) {
    pairs.push([i + head, j + head]);
  }
  for (let k = 0; k < tail; k += 1) {
    pairs.push([before.length - tail + k, after.length - tail + k]);
  }

  return pairs;
}

/**
 * A heaviest common run of two lists, where a match on `before[i]` weighs
 * `weights[i]`, chosen as `alignBlocks()` says. With every weight 1 it is a
 * longest common run.
 */
function longestRun(
  before: readonly string[],
  after: readonly string[],
  weights: readonly number[],
): [number, number][] {
  const rows = before.length;
  const columns = after.length;
  // best[i * width + j]: the heaviest common run of before[i:] and after[j:].
  const width = columns + 1;
  const best = new Float64Array((rows + 1) * width);
  const at = (i: number, j: number) => best[i * width + j] ?? 0;

  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = columns - 1; j >= 0; j -= 1) {
      const skip = Math.max(at(i + 1, j), at(i, j + 1));

      best[i * width + j] =
        before[i] === after[j] ? Math.max(at(i + 1, j + 1) + (weights[i] ?? 1), skip) : skip;
    }
  }

  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;

  while (i < rows && j < columns) {
    if (before[i] === after[j] && at(i, j) === at(i + 1, j + 1) + (weights[i] ?? 1)) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (at(i + 1, j) >= at(i, j + 1)) {
      i += 1;
    } else {
      j += 1;
    }
  }

  return pairs;
}

/**
 * Where each kept block sits in the draft, by its opened id. The draft must
 * keep blocks of the opened version only, in order, and each at most once,
 * as `buildSave()` writes it: anything else is not a draft of that version.
 */
function keptPositions(
  opened: readonly OpenedBlock[],
  sent: readonly SaveEntry[],
): Map<number, number> {
  const positions = new Map<number, number>();
  let last = -1;

  sent.forEach((entry, position) => {
    if (!("kept" in entry)) return;

    const block = opened[entry.kept];

    if (
      !block ||
      block.id !== entry.kept ||
      entry.kept <= last ||
      block.sha256 !== entry.hash
    ) {
      throw new DocumentIntegrityError(
        "Your draft does not match the version you opened, so Turva cannot compare it.",
      );
    }

    positions.set(entry.kept, position);
    last = entry.kept;
  });

  return positions;
}

/** A stretch between two anchors, and who changed it. */
function stretchOf(
  opened: OpenedBlock[],
  mine: SaveEntry[],
  theirs: OpenedBlock[],
  authors: (number | null)[],
): Stretch {
  const mineChanged = !keepsExactly(mine, opened);
  const theirsChanged = !sameHashes(theirs, opened);
  let kind: StretchKind = "unchanged";

  if (mineChanged && theirsChanged) kind = sameContent(mine, theirs) ? "same" : "clash";
  else if (mineChanged) kind = "mine";
  else if (theirsChanged) kind = "theirs";

  return { kind, opened, mine, theirs, authors };
}

/** Whether the draft's entries keep exactly these opened blocks, in order. */
function keepsExactly(mine: readonly SaveEntry[], opened: readonly OpenedBlock[]): boolean {
  return (
    mine.length === opened.length &&
    mine.every((entry, index) => "kept" in entry && entry.kept === opened[index]?.id)
  );
}

function sameHashes(left: readonly OpenedBlock[], right: readonly OpenedBlock[]): boolean {
  return (
    left.length === right.length &&
    left.every((block, index) => block.sha256 === right[index]?.sha256)
  );
}

/**
 * Whether the draft and the newer version made the same change: each entry
 * kept the block the newer version holds, or wrote its text. Line endings
 * are compared folded, as the editor hands them back.
 */
function sameContent(mine: readonly SaveEntry[], theirs: readonly OpenedBlock[]): boolean {
  return (
    mine.length === theirs.length &&
    mine.every((entry, index) => {
      const block = theirs[index];

      if (!block) return false;
      if ("kept" in entry) return entry.hash === block.sha256;

      return sameLines(entry.text, block.text);
    })
  );
}

function authorsOf(
  authors: readonly (number | null)[] | null,
  from: number,
  to: number,
): (number | null)[] {
  const named: (number | null)[] = [];

  for (let index = from; index < to; index += 1) named.push(authors?.[index] ?? null);

  return named;
}

/** Keep a stretch that holds anything. */
function push(stretches: Stretch[], stretch: Stretch) {
  if (stretch.opened.length || stretch.mine.length || stretch.theirs.length) {
    stretches.push(stretch);
  }
}
