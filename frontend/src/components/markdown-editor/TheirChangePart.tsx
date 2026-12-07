/**
 * TheirChangePart Component
 *
 * Somebody else's change to a document, made after the person opened it:
 * the newer version's text, labelled with who last changed it and when,
 * such as "Changed by Joseph Okafor, 7 Dec 2026, 14:20". Where Turva
 * cannot say who, it says "Changed since you opened it", and never
 * guesses. A part somebody deleted is labelled where it was.
 *
 * Nothing needs deciding: the text is the newer version's, and the person
 * may go on to edit it as usual. Built on `ChangeMark`.
 *
 * @example
 * ```tsx
 * <TheirChangePart author={commit}>
 *   <NodeViewContent />
 * </TheirChangePart>
 * ```
 */

import type { ReactNode } from "react";

import type { Commit } from "@/api/types";
import ChangeMark from "./ChangeMark";

export interface TheirChangePartProps {
  /** The save that last changed it, or null when Turva cannot say */
  author: Commit | null;
  /** True when the change deleted parts, so there is no text to show */
  deletion?: boolean;
  /** The newer version's text, which the person may edit */
  children?: ReactNode;
}

export default function TheirChangePart({
  author,
  deletion = false,
  children,
}: TheirChangePartProps) {
  return (
    <ChangeMark tone="theirs" label={theirLabel(author, deletion)}>
      {children}
    </ChangeMark>
  );
}

/** "Changed by Joseph Okafor, 7 Dec 2026, 14:20", or what Turva can say instead. */
function theirLabel(author: Commit | null, deletion: boolean): ReactNode {
  const verb = deletion ? "Deleted" : "Changed";

  if (!author)
    return deletion
      ? "A part was deleted here since you opened it"
      : `${verb} since you opened it`;

  return (
    <>
      {verb} by {author.author_name},{" "}
      <time dateTime={author.committed_at}>
        {new Date(author.committed_at).toLocaleString("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      </time>
    </>
  );
}
