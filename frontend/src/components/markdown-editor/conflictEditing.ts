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
 * A clash, a part both people changed differently, is decided the same
 * way, as a carried-over change with `clash` set: "Use mine" keeps the
 * person's version, "Use newer" the newer one, and "Edit" opens the newer
 * version's text to edit, with the person's version above it.
 *
 * No editor or React import: it is tested on its own.
 */

import type { JSONContent } from "@tiptap/core";

import type { Commit, SafetyDocumentChanges, SavedChange } from "@/api/types";
import { DocumentIntegrityError, type ClassifiedBlock, type SaveEntry } from "./blocks";
import type { ClashSide } from "./clashChanges";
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
   * the editor here. Always true for a clash, whose "Edit" opens the newer
   * version's parts, locked ones through unlocking as anywhere else.
   */
  editable: boolean;
  /** Set when both people changed this part differently; null for the person's change alone */
  clash: Clash | null;
}

/** What a clash shows, beyond what any carried-over change has. */
export interface Clash {
  /** The index in `changes.commits` of the save that last changed it, or null */
  author: number | null;
  /** The newer version's parts, as the "Changes" view compares them */
  newer: ClashSide[];
  /** The person's parts, as they sent them */
  mine: ClashSide[];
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
 * @throws DocumentIntegrityError - The stretches do not cover `latest`
 *   exactly, or a carried-over change does not fit the newer version.
 */
export function conflictOpening(
  latest: readonly ClassifiedBlock[],
  { stretches, changes }: DocumentConflict,
): ConflictOpening {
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

    if (stretch.kind === "mine" || stretch.kind === "clash") {
      const change =
        stretch.kind === "mine"
          ? carriedChange(carried.length, stretch, covers)
          : clashChange(carried.length, stretch, covers, changes);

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

  return {
    id,
    entries,
    covers: [...covers],
    editable: editable && entries.length > 0,
    clash: null,
  };
}

/**
 * A clash as a carried-over change. The person's kept parts the newer
 * version still holds unchanged are named by its ids; any other kept part
 * is sent as its stored text, since the newer version no longer has it.
 */
function clashChange(
  id: number,
  stretch: Stretch,
  covers: readonly ClassifiedBlock[],
  changes: SafetyDocumentChanges | null,
): CarriedChange {
  const opened = new Map(stretch.opened.map((block) => [block.id, block]));
  const mine: ClashSide[] = [];
  let lastUsed = -1;

  const entries = stretch.mine.map((entry): SaveEntry => {
    if (!("kept" in entry)) {
      mine.push({
        text: entry.text,
        structure: "markdown" in entry ? null : entry.structure,
        locked: false,
      });

      return entry;
    }

    const block = opened.get(entry.kept);

    if (block?.sha256 !== entry.hash) {
      throw new DocumentIntegrityError(
        "Turva cannot carry your change over: it does not fit the newer version.",
      );
    }

    const at = covers.findIndex(
      (each, index) => index > lastUsed && each.block.sha256 === block.sha256,
    );
    const same = covers[at];

    mine.push({ text: block.text, structure: block.structure, locked: !block.editable });
    if (same) {
      lastUsed = at;

      return { kept: same.block.id, hash: same.block.sha256 };
    }

    return block.editable
      ? { text: block.text, structure: block.structure }
      : { text: block.text, markdown: true };
  });

  return {
    id,
    entries,
    covers: [...covers],
    editable: true,
    clash: {
      author: covers.length > 0 ? lastAuthor(stretch.authors) : deletedBy(stretch, changes),
      newer: covers.map(({ block, editable }) => ({
        text: block.text,
        structure: block.structure,
        locked: !editable,
      })),
      mine,
    },
  };
}

/**
 * The parts "Edit" puts in the editor for a clash: the newer version's,
 * each by its id, so a part left as it is stays kept.
 */
export function clashEditContent(change: CarriedChange): JSONContent[] {
  const content = change.covers.map(nodeOf);

  return content.length > 0 ? content : [{ type: "paragraph" }];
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

/**
 * "Joseph Okafor saved a newer version while you were editing." The
 * person's own saves, such as from another tab, are "you", named last.
 */
export function whoSaved(commits: readonly SavedChange[]): string {
  const others = [
    ...new Set(commits.filter((commit) => !commit.by_you).map((commit) => commit.author_name)),
  ];
  const names = commits.some((commit) => commit.by_you) ? [...others, "you"] : others;

  if (names.length === 0) return "Somebody saved a newer version while you were editing.";
  if (others.length === 0) {
    return commits.length === 1
      ? "You saved a newer version elsewhere while you were editing."
      : "You saved newer versions elsewhere while you were editing.";
  }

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

/** The label above a clash, for each decision. */
export const CLASH_LABELS: Readonly<Record<Decision, string>> = {
  undecided: "You both changed this: decide before saving",
  kept: "You both changed this: your version is used",
  dropped: "You both changed this: the newer version is used",
  edited: "You both changed this: you are editing it",
};

/** The same labels, where the newer save was the person's own, such as from another tab. */
export const OWN_CLASH_LABELS: Readonly<Record<Decision, string>> = {
  undecided: "You changed this in two places: decide before saving",
  kept: "You changed this in two places: this version is used",
  dropped: "You changed this in two places: the version you saved is used",
  edited: "You changed this in two places: you are editing it",
};

/** When a save was made, as "7 Dec 2026, 14:20". */
export function savedAt(commit: Commit): string {
  return new Date(commit.committed_at).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
