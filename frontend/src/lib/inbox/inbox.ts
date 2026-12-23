/**
 * The inbox: what is waiting on the person signed in
 *
 * A count from each source that has something waiting, which the envelope
 * in the top ribbon totals: together, exactly the inbox's rows still to
 * do. A source is a notice, which waits until its person opens it, or a
 * task, which waits until it is done. The server decides both; see
 * `app/inbox/sources.py`.
 */

import { api } from "@/api/client";

/** How often the envelope asks again while the tab is visible. */
export const INBOX_REFRESH_MS = 60_000;

/** What takes a source's things off the count. */
export type InboxKind = "notice" | "task";

/** The sources this client knows. A new source on the server needs adding here. */
export const KNOWN_SOURCES = [
  "evidence_to_give",
  "evidence_to_decide",
  "evidence_returned",
  "evidence_verified",
] as const;

/** One of the sources this client knows. */
export type InboxSourceKey = (typeof KNOWN_SOURCES)[number];

/** One source's count, as `GET /inbox/` sends it. */
export interface InboxCount {
  source: InboxSourceKey;
  kind: InboxKind;
  count: number;
}

/** Everything waiting on the person, as `GET /inbox/` sends it. */
export interface InboxSummary {
  total: number;
  sources: InboxCount[];
}

/** Ask the server what is waiting. The answer is checked by `inboxTotal`. */
export function getInbox(signal?: AbortSignal): Promise<unknown> {
  return api.get<unknown>("/inbox/", signal);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isKnownSource(value: unknown): value is InboxSourceKey {
  return typeof value === "string" && KNOWN_SOURCES.some((known) => known === value);
}

function isInboxCount(value: unknown): value is InboxCount {
  return (
    isRecord(value) &&
    isKnownSource(value.source) &&
    (value.kind === "notice" || value.kind === "task") &&
    typeof value.count === "number" &&
    Number.isInteger(value.count) &&
    value.count > 0
  );
}

/**
 * The number the envelope shows.
 *
 * Only the sources this client knows are counted, and an answer of the
 * wrong shape counts as nothing: the envelope is on every page, so it must
 * never be what breaks one.
 */
export function inboxTotal(answer: unknown): number {
  if (!isRecord(answer) || !Array.isArray(answer.sources)) return 0;

  return answer.sources.filter(isInboxCount).reduce((total, value) => total + value.count, 0);
}

const CHANGED = "turva:inbox-changed";

/** Tell the envelope to ask again, after a page has dealt with something. */
export function inboxChanged(): void {
  window.dispatchEvent(new Event(CHANGED));
}

/** Listen for `inboxChanged`. Returns the function that stops listening. */
export function onInboxChanged(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);

  return () => window.removeEventListener(CHANGED, listener);
}

const COUNT_CHANGED = "turva:inbox-count-changed";

/**
 * Say the envelope's count has changed since its last answer, so a page
 * showing what is waiting, the inbox, can fetch its list again and agree
 * with the envelope. `useInbox` calls it; a page has no need to.
 */
export function inboxCountChanged(): void {
  window.dispatchEvent(new Event(COUNT_CHANGED));
}

/** Listen for `inboxCountChanged`. Returns the function that stops listening. */
export function onInboxCountChanged(listener: () => void): () => void {
  window.addEventListener(COUNT_CHANGED, listener);

  return () => window.removeEventListener(COUNT_CHANGED, listener);
}
