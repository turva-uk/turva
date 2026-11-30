/**
 * How a document's version and saves read, wherever they are shown: on
 * the document's own page and in its file's list of documents.
 *
 * Functions rather than components, so a table cell sees the text or
 * `<time>` itself and styles it as text; see `isTextContent`.
 */

import type { ReactNode } from "react";

import type { Commit } from "@/lib/safety";

/** Whether there is a version to give: a whole number, from 1. */
export function hasVersion(version: number | null): boolean {
  return Number.isSafeInteger(version) && Number(version) > 0;
}

/** "3", or that there is no version to give: never a guess. */
export function versionText(version: number | null): string {
  return hasVersion(version) ? String(version) : "Unavailable";
}

/** When a change was saved, as a date and time, or that none is recorded. */
export function savedAt(commit: Commit | null): ReactNode {
  if (!commit) return "Not recorded";

  return (
    <time dateTime={commit.committed_at}>
      {new Date(commit.committed_at).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      })}
    </time>
  );
}
