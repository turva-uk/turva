/**
 * A hazard or mitigation form reopened on a newer version (#260).
 *
 * When a save is refused because somebody saved first, the form reopens
 * on the newer version with the person's draft carried over. Each field
 * is settled by comparing three values: the one the form opened, the
 * draft, and the newer one.
 *
 * - **Only they changed it**: the newer value is taken, and the form says
 *   who changed it.
 * - **Only the person changed it**: the draft is kept.
 * - **Both changed it differently**: a clash. The draft stays in the box
 *   until the person picks one, and the form will not save until they do.
 *
 * Nothing here saves, and a stale judgement is never sent without the
 * person seeing what changed (ADR 0004). Scores are settled as any field
 * is; their risk level is still only ever the server's (TH-008).
 */

import type { RecordChanges, SavedChange } from "@/api/types";

import type { HazardDraft, MitigationDraft } from "./types";

/** The hazard form's fields, by the names the server's `changed_since.fields` uses. */
export const HAZARD_FORM_FIELDS = [
  "title",
  "status",
  "owner",
  "cause",
  "effect",
  "harm",
  "initial",
  "residual",
  "justification",
] as const satisfies readonly (keyof HazardDraft)[];

/** The mitigation form's fields, as for `HAZARD_FORM_FIELDS`. */
export const MITIGATION_FORM_FIELDS = [
  "title",
  "status",
  "owner",
  "control_type",
  "hazards",
  "evidence",
] as const satisfies readonly (keyof MitigationDraft)[];

/** A field the hazard form edits. */
export type HazardFormField = (typeof HAZARD_FORM_FIELDS)[number];

/** A field the mitigation form edits. */
export type MitigationFormField = (typeof MITIGATION_FORM_FIELDS)[number];

/** How one field was settled, where it needs saying. A field only the person changed needs none. */
export type Settlement<T, K extends keyof T = keyof T> =
  /** Only they changed it: the form holds their value */
  | { field: K; kind: "theirs"; by: SavedChange | null }
  /** Both changed it differently: the person must pick one */
  | { field: K; kind: "clash"; mine: T[K]; theirs: T[K]; by: SavedChange | null };

/** The same value, compared by structure: text, scores, a list of identifiers. */
function same(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((each, at) => same(each, right[at]));
  }
  if (
    typeof left !== "object" ||
    typeof right !== "object" ||
    left === null ||
    right === null ||
    Array.isArray(left) ||
    Array.isArray(right)
  ) {
    return false;
  }

  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);

  return [...keys].every((key) => same(Reflect.get(left, key), Reflect.get(right, key)));
}

/** The save that last changed `field`, as the server named it, or null where it could not. */
function commitFor(changes: RecordChanges, field: string): SavedChange | null {
  const index = changes.fields?.[field];

  return index === undefined ? null : (changes.commits[index] ?? null);
}

/**
 * Settle each field of a draft against a newer version.
 *
 * @param fields - The fields the form edits.
 * @param opened - The values the form opened.
 * @param draft - The values the person sent.
 * @param newer - The newer version's values.
 * @param changes - Who changed what, from the server's `changed_since`.
 * @returns The values to reopen the form on, and each settlement to show.
 */
export function settleFields<T extends object, K extends keyof T & string>(
  fields: readonly K[],
  opened: T,
  draft: T,
  newer: T,
  changes: RecordChanges,
): { value: T; settlements: Settlement<T, K>[] } {
  let value = draft;
  const settlements: Settlement<T, K>[] = [];

  for (const field of fields) {
    const theirsChanged = !same(opened[field], newer[field]);
    const mineChanged = !same(opened[field], draft[field]);

    if (!theirsChanged || same(draft[field], newer[field])) continue;

    const by = commitFor(changes, field);

    if (mineChanged) {
      settlements.push({ field, kind: "clash", mine: draft[field], theirs: newer[field], by });
    } else {
      value = { ...value, [field]: newer[field] };
      settlements.push({ field, kind: "theirs", by });
    }
  }

  return { value, settlements };
}

/** The save that last changed or removed a narrative part, or null where Turva cannot say. */
export function narrativeChangedBy(changes: RecordChanges): SavedChange | null {
  const indexes = [
    ...(changes.blocks ?? []).filter((index): index is number => index !== null),
    ...(changes.deleted ?? []).map((each) => each.commit),
  ];

  return indexes.length === 0 ? null : (changes.commits[Math.max(...indexes)] ?? null);
}

/**
 * The line above a field, or the narrative, that only somebody else
 * changed, naming the field, who changed it and when, or that Turva could
 * not say who.
 */
export function changedSinceText(label: string, by: SavedChange | null): string {
  if (!by) {
    return `${label}: changed in a newer save after you opened the form. The form shows the newer version.`;
  }

  const when = new Date(by.committed_at).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  if (by.by_you) {
    return `${label}: you saved a change to it elsewhere on ${when}, after you opened the form. The form shows that version.`;
  }

  return `${label}: changed by ${by.author_name.trim() || "somebody else"} on ${when}, after you opened the form. The form shows their version.`;
}

/**
 * The title once a form or document reopens on a newer version. It names
 * nobody, so it is right whether somebody else saved it or the person did,
 * in another tab.
 */
export const NEWER_VERSION_TITLE = "A newer version was saved while you were editing";

/** What the form says, directly below the title, once it reopens on a newer version. */
export function reopenedMessage(decisions: boolean): { title: string; description: string } {
  return {
    title: NEWER_VERSION_TITLE,
    description: decisions
      ? "Nothing has been saved yet. The form now shows the newer version with your changes kept. Where both changed the same thing, choose which to keep, then save."
      : "Nothing has been saved yet. The form now shows the newer version with your changes kept, and its changes marked. Check them, then save.",
  };
}
