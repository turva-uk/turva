/**
 * TheirChangePart Component
 *
 * Somebody else's change to a document, made after the person opened it:
 * the newer version's text, labelled with who last changed it and when,
 * such as "Changed by Joseph Okafor, 7 Dec 2026, 14:20". Where Turva
 * cannot say who, it says "Changed since you opened it", and never
 * guesses. A part somebody deleted is labelled where it was, "Deleted
 * by ...", with what was deleted struck through beneath. The title says
 * it in words, and names the card, so a screen reader that does not say
 * the line still hears that it was deleted.
 *
 * Nothing needs deciding: the text is the newer version's, and the person
 * may go on to edit it as usual. A `VersionCard`, with the text in a
 * `QuotedText` lined up with the boxes of the decisions round it.
 *
 * @example
 * ```tsx
 * <TheirChangePart author={commit}>
 *   <NodeViewContent />
 * </TheirChangePart>
 * ```
 */

import type { ReactNode } from "react";

import type { SavedChange } from "@/api/types";
import { QuotedText } from "@/components/text-panel";
import { VersionCard } from "@/components/version-card";
import { savedAt, type DeletedParts } from "./conflictEditing";
import PartVersion from "./PartVersion";

export type TheirChangePartProps = {
  /** The save that last changed it, or null when Turva cannot say */
  author: SavedChange | null;
} & (
  | {
      deletion?: false;
      deleted?: never;
      /** The newer version's text, which the person may edit */
      children: ReactNode;
    }
  | {
      /** The change deleted parts, so nothing of it is left */
      deletion: true;
      /** The parts deleted, as Markdown, shown struck through: at least one */
      deleted: DeletedParts;
      children?: never;
    }
);

export default function TheirChangePart(props: TheirChangePartProps) {
  const text = props.deletion ? (
    <PartVersion deleted texts={props.deleted} />
  ) : (
    <QuotedText>{props.children}</QuotedText>
  );

  return (
    <VersionCard
      title={theirLabel(props.author, props.deletion === true)}
      inDocument
      alignWithChoices
    >
      {text}
    </VersionCard>
  );
}

/** "Changed by Joseph Okafor, 7 Dec 2026, 14:20", or what Turva can say instead. */
function theirLabel(author: SavedChange | null, deletion: boolean): ReactNode {
  const verb = deletion ? "Deleted" : "Changed";

  if (!author)
    return deletion
      ? "A part was deleted here since you opened it"
      : `${verb} since you opened it`;

  return (
    <>
      {verb} by {author.by_you ? "you elsewhere" : author.author_name},{" "}
      <time dateTime={author.committed_at}>{savedAt(author)}</time>
    </>
  );
}
