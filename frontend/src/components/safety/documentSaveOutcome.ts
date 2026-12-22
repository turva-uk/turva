/**
 * What a document save's answer means for the person: what they are told,
 * and whether the draft can still be saved where it is. Used by
 * `SafetyDocumentEditor`.
 *
 * Only a save Turva answered with success saved anything. A refusal the
 * server made before writing, any other 4xx, says nothing was saved. A
 * failure that could come after a write, a 5xx, a lost connection or no
 * answer at all, says the save may not have happened, and points to the
 * latest version to check.
 */

import { ApiError } from "@/api/client";
import type { EditorIntegrityFailure } from "@/components/markdown-editor";
import {
  DocumentIntegrityError,
  UncheckedPartsError,
} from "@/components/markdown-editor/blocks";
import { UndecidedChangesError } from "@/components/markdown-editor/conflictEditing";
import { NEWER_EDITS_NOT_SAVED } from "@/components/warnings";
import { NEWER_VERSION_TITLE } from "@/lib/safety";

/** How the last save went, and so what the person is told. */
export type Outcome =
  | { kind: "none" }
  | { kind: "saved" }
  /**
   * Saved, but more was typed before the answer came: the saved version
   * holds the text as it was when Save was pressed. The draft stays,
   * read-only, since it belongs to the version before the save.
   */
  | { kind: "behind" }
  /**
   * The file changed after it was opened, and Turva could not reopen the
   * editor on the newer version: nothing saved, the editor frozen. `reason`
   * says why it could not, when it tried.
   */
  | { kind: "conflict"; reason?: string }
  /** Editing rights have gone: nothing saved, the editor frozen */
  | { kind: "revoked"; detail: string }
  /** Turva could not prove the save right: nothing saved */
  | { kind: "refused"; failure: EditorIntegrityFailure }
  /** The save may or may not have happened */
  | { kind: "uncertain"; detail: string }
  /** The server refused the request before writing, and said why */
  | { kind: "rejected"; detail: string };

/** After these, the draft cannot be saved from here: it stays on screen, read-only. */
export const FROZEN: ReadonlySet<Outcome["kind"]> = new Set(["conflict", "revoked", "behind"]);

/** Said directly below the title when a save answers after more was typed. */
export const BEHIND = {
  title: NEWER_EDITS_NOT_SAVED,
  description: (title: string) =>
    `Turva saved the ${title} as it was when you pressed Save. What you typed after that is still here, but it is not saved. To keep it, open the saved version and add it there.`,
};

export const CONFLICT =
  "Somebody saved a newer version after you opened this one, so nothing was saved. Your draft is still here, and Turva has not put the newer text into it. Open the latest version to see what changed.";

/** Said directly below the title when the editor reopens on the newer version. */
export const REOPENED = {
  title: NEWER_VERSION_TITLE,
  description: "Nothing has been saved yet. Decide each marked part, then save.",
};

/** Beside Save, once somebody has saved a newer version while this one is open. */
export const NEWER_BESIDE_SAVE =
  "A newer version has been saved. When you save, Turva shows you each difference to decide.";

/** Beside a hazard's or mitigation's Save, once somebody has saved a newer version of it. */
export const NEWER_BESIDE_RECORD_SAVE =
  "A newer version has been saved. When you save, Turva shows you what changed and asks about anything you both changed.";

export const UNCERTAIN =
  "Turva has not confirmed whether the save happened. Your draft is still here. Open the latest version in a new tab to check, before you save again.";

/** What a failed save means for the person, from the server's answer. */
export function outcomeOf(error: unknown): Outcome {
  if (!(error instanceof ApiError)) {
    return { kind: "uncertain", detail: UNCERTAIN };
  }

  switch (error.status) {
    case 409:
      return { kind: "conflict" };
    case 403:
      return { kind: "revoked", detail: error.message };
    case 422:
      return { kind: "refused", failure: { kind: "not-saved", detail: error.message } };
  }

  // Refused before anything was written: signed out, not found, too many
  // requests, or a request the server would not take.
  if (error.status >= 400 && error.status < 500) {
    return { kind: "rejected", detail: error.message };
  }

  // A lost connection, or a failing or busy server: the request may have
  // reached Turva, so it may have saved.
  return { kind: "uncertain", detail: `${error.message} ${UNCERTAIN}` };
}

/**
 * What the person is told when the save could not even be prepared. An
 * unticked part says nothing here: the editor shows the error beside its
 * box. Anything else is refused loudly, whatever it was.
 */
export function refusalOf(error: unknown): Outcome {
  // Parts that need attention show their own errors, and are counted by
  // `partsNeedingAttention`: no outcome of their own.
  if (partsNeedingAttention(error) !== null) return { kind: "none" };
  if (error instanceof DocumentIntegrityError) {
    return {
      kind: "refused",
      failure: { kind: "not-saved", detail: error.message, saysWhatToDo: error.saysWhatToDo },
    };
  }

  const reason = error instanceof Error ? error.message : String(error);

  return {
    kind: "refused",
    failure: {
      kind: "not-saved",
      detail: `Nothing was saved. Turva could not prepare the save: ${reason}`,
    },
  };
}

/**
 * How many parts a refused save found needing attention: unticked parts
 * someone unlocked, or carried-over changes with no decision yet. Null for
 * any other refusal, which says why in its own words.
 */
export function partsNeedingAttention(error: unknown): number | null {
  if (error instanceof UncheckedPartsError) return error.blocks.length;
  if (error instanceof UndecidedChangesError) return error.count;

  return null;
}
