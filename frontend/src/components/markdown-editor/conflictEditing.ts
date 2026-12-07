/**
 * Opening the newer version of a document with the person's own changes
 * carried over, after their save met a version somebody else saved first.
 *
 * The editor opens the newer version whole. Each stretch `compareVersions()`
 * calls "mine" is put back in, as a carried-over change the person must
 * decide: keep it, drop it, or edit it. Each "theirs" stretch is ordinary
 * text, labelled with who changed it. Nothing is folded away, so the person
 * reads the whole document.
 *
 * A carried-over change is saved from the entries the person already sent,
 * never read back through the editor: "Keep" sends exactly what was sent,
 * with each kept part named by the newer version's id. "Drop" keeps the
 * newer version's parts. Only "Edit" puts the change back into the editor.
 *
 * No editor or React import: it is tested on its own.
 */

import type { JSONContent } from "@tiptap/core";

import type { Commit, SafetyDocumentChanges } from "@/api/types";
import { DocumentIntegrityError, type ClassifiedBlock, type SaveEntry } from "./blocks";
import type { Stretch } from "./conflict";

/** What the editor needs to open a conflict: the comparison, and who changed what. */
export interface DocumentConflict {
  /** `compareVersions()`'s stretches for the opened, sent and newer versions */
  stretches: readonly Stretch[];
  /** Who changed the document after it was opened, from the server */
  changes: SafetyDocumentChanges | null;
}

/** What the person decided for one carried-over change. */
export type Decision = "undecided" | "kept" | "dropped" | "edited";

/** One of the person's own changes, carried over onto the newer version. */
export interface CarriedChange {
  /** Its number, from 0, in document order */
  id: number;
  /** The entries the person sent for it, each kept part named by the newer version's id */
  entries: SaveEntry[];
  /** The newer version's blocks it replaces: what "Drop" puts back */
  covers: ClassifiedBlock[];
  /**
   * Whether "Edit" is offered: only when every entry is formatted text or
   * a kept formatted part. A locked part's text is never read back into
   * the editor here.
   */
  editable: boolean;
}

/** Somebody else's change, labelled with who made it. */
export interface TheirChange {
  /** Its number, from 0, in document order */
  id: number;
  /** The index in `changes.commits` of the save that last changed it, or null */
  author: number | null;
  /** True when the change only deleted parts, so there is no text to show */
  deletion: boolean;
}

/** The newer version, opened with the person's changes carried over. */
export interface ConflictOpening {
  /** The editor's opening content */
  doc: JSONContent;
  carried: CarriedChange[];
  theirs: TheirChange[];
}

/**
 * A comparison holding a clash: a part both people changed differently.
 * Refused until clashes can be decided, so a conflict never opens with one
 * half handled.
 */
export class ClashNotShownError extends DocumentIntegrityError {
  constructor() {
    super(
      "Turva cannot yet show a part that you and somebody else both changed. Open the latest version to see what changed.",
    );
    this.name = "ClashNotShownError";
  }
}

/** A save refused because some carried-over changes have no decision yet. */
export class UndecidedChangesError extends DocumentIntegrityError {
  /** How many carried-over changes still need a decision */
  readonly count: number;

  constructor(count: number) {
    super(`Nothing was saved. ${undecidedText(count)}`);
    this.name = "UndecidedChangesError";
    this.count = count;
  }
}

/** "1 part still needs your decision", or "3 parts still need your decision". */
export function undecidedText(count: number): string {
  return count === 1
    ? "1 part still needs your decision."
    : `${String(count)} parts still need your decision.`;
}

/**
 * Build the editor's opening content for a conflict.
 *
 * @param latest - The newer version's blocks, classified as for any document.
 * @param conflict - `compareVersions()`'s stretches, whose `theirs` blocks
 *   are those of `latest`, in order, and who changed what.
 * @throws ClashNotShownError - A stretch is a clash.
 * @throws DocumentIntegrityError - The stretches do not cover `latest`
 *   exactly, or a carried-over change does not fit the newer version.
 */
export function conflictOpening(
  latest: readonly ClassifiedBlock[],
  { stretches, changes }: DocumentConflict,
): ConflictOpening {
  if (stretches.some((stretch) => stretch.kind === "clash")) throw new ClashNotShownError();

  const byId = new Map(latest.map((each) => [each.block.id, each]));
  const content: JSONContent[] = [];
  const carried: CarriedChange[] = [];
  const theirs: TheirChange[] = [];
  let seen = 0;

  for (const stretch of stretches) {
    const covers = stretch.theirs.map((block) => {
      const classified = byId.get(block.id);

      if (classified?.block.sha256 !== block.sha256 || block.id !== seen) {
        throw new DocumentIntegrityError(
          "Turva cannot show the newer version: the comparison does not match it.",
        );
      }
      seen += 1;

      return classified;
    });

    if (stretch.kind === "mine") {
      const change = carriedChange(carried.length, stretch, covers);

      carried.push(change);
      content.push({ type: "carriedChange", attrs: { changeId: change.id } });
      continue;
    }

    const nodes = covers.map(nodeOf);

    if (stretch.kind !== "theirs") {
      content.push(...nodes);
      continue;
    }

    const deletion = nodes.length === 0;
    const change: TheirChange = {
      id: theirs.length,
      author: deletion ? deletedBy(stretch, changes) : lastAuthor(stretch.authors),
      deletion,
    };

    theirs.push(change);
    content.push(
      change.deletion
        ? { type: "theirDeletion", attrs: { changeId: change.id } }
        : { type: "theirChange", attrs: { changeId: change.id }, content: nodes },
    );
  }

  if (seen !== latest.length) {
    throw new DocumentIntegrityError(
      "Turva cannot show the newer version: the comparison does not match it.",
    );
  }

  return {
    doc: { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] },
    carried,
    theirs,
  };
}

/**
 * The parts "Edit" puts in the editor for a carried-over change: each kept
 * part as the newer version's node, by its id, and each written part as the
 * editor reads its Markdown.
 *
 * @param read - The editor's reading of a written part's Markdown.
 */
export function editableContent(
  change: CarriedChange,
  read: (markdown: string) => JSONContent[],
): JSONContent[] {
  const byId = new Map(change.covers.map((each) => [each.block.id, each]));
  const content = change.entries.flatMap((entry) => {
    if ("kept" in entry) {
      const kept = byId.get(entry.kept);

      return kept ? [nodeOf(kept)] : [];
    }

    return read(entry.text);
  });

  // An edited change is never empty: the person writes into it.
  return content.length > 0 ? content : [{ type: "paragraph" }];
}

/**
 * Who deleted the opened parts in a stretch of somebody else's change,
 * from `changes.deleted`: the latest save that removed one of them.
 */
export function deletedBy(
  stretch: Stretch,
  changes: SafetyDocumentChanges | null,
): number | null {
  const removed = new Map((changes?.deleted ?? []).map((each) => [each.id, each.commit]));

  return lastAuthor(stretch.opened.map((block) => removed.get(block.id) ?? null));
}

/** The text of the parts a carried-over change shows, as stored or as written. */
export function carriedTexts(change: CarriedChange): string[] {
  const byId = new Map(change.covers.map((each) => [each.block.id, each.block.text]));

  return change.entries.map((entry) =>
    "kept" in entry ? (byId.get(entry.kept) ?? "") : entry.text,
  );
}

/** A "mine" stretch as a carried-over change, its kept parts named by the newer version's ids. */
function carriedChange(
  id: number,
  stretch: Stretch,
  covers: readonly ClassifiedBlock[],
): CarriedChange {
  const entries = stretch.mine.map((entry): SaveEntry => {
    if (!("kept" in entry)) return entry;

    // Only the draft changed this stretch, so the newer version holds the
    // opened parts unchanged, in the same order.
    const index = stretch.opened.findIndex((block) => block.id === entry.kept);
    const newer = covers[index];

    if (index < 0 || newer?.block.sha256 !== entry.hash) {
      throw new DocumentIntegrityError(
        "Turva cannot carry your change over: it does not fit the newer version.",
      );
    }

    return { ...entry, kept: newer.block.id, hash: newer.block.sha256 };
  });
  const byId = new Map(covers.map((each) => [each.block.id, each]));
  const editable = entries.every((entry) =>
    "kept" in entry ? byId.get(entry.kept)?.editable === true : !("markdown" in entry),
  );

  return { id, entries, covers: [...covers], editable: editable && entries.length > 0 };
}

/** The editor's node for a block of the newer version, carrying its id. */
function nodeOf({ block, content }: ClassifiedBlock): JSONContent {
  return content === null
    ? { type: "protectedBlock", attrs: { blockId: block.id } }
    : { ...content, attrs: { ...content.attrs, blockId: block.id } };
}

/** The latest of the saves named, or null when none is. */
function lastAuthor(authors: readonly (number | null)[]): number | null {
  const named = authors.filter((author): author is number => author !== null);

  return named.length > 0 ? Math.max(...named) : null;
}

/** "Joseph Okafor saved a newer version while you were editing." */
export function whoSaved(commits: readonly Commit[]): string {
  const names = [...new Set(commits.map((commit) => commit.author_name))];

  if (names.length === 0) return "Somebody saved a newer version while you were editing.";

  const last = names.pop() ?? "";
  const who = names.length > 0 ? `${names.join(", ")} and ${last}` : last;

  return commits.length === 1
    ? `${who} saved a newer version while you were editing.`
    : `${who} saved newer versions while you were editing.`;
}

/** The label above the change, for each decision. */
export const CARRIED_LABELS: Readonly<Record<Decision, string>> = {
  undecided: "Your change, carried over",
  kept: "Your change, carried over: kept",
  dropped: "Your change, carried over: dropped",
  edited: "Your change, carried over: you are editing it",
};
