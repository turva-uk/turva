/**
 * TheirChangePart Component
 *
 * Somebody else's change to a document, made after the person opened it:
 * the newer version's text, labelled with who last changed it and when,
 * such as "Changed by Joseph Okafor, 7 Dec 2026, 14:20". Where Turva
 * cannot say who, it says "Changed since you opened it", and never
 * guesses. A part somebody deleted is labelled where it was, with what
 * was deleted struck through beneath, and a sentence saying it is no
 * longer in the document, since a screen reader may not say the line.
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
import { Box, Stack } from "@mantine/core";

import type { SavedChange } from "@/api/types";
import { BodyText, MarkdownView } from "@/components/typography";
import ChangeMark from "./ChangeMark";
import { savedAt } from "./conflictEditing";
import classes from "./TheirChangePart.module.css";

export interface TheirChangePartProps {
  /** The save that last changed it, or null when Turva cannot say */
  author: SavedChange | null;
  /** True when the change deleted parts, so nothing of it is left */
  deletion?: boolean;
  /** For a deletion, the parts deleted, as Markdown, shown struck through */
  deleted?: readonly string[];
  /** The newer version's text, which the person may edit */
  children?: ReactNode;
}

export default function TheirChangePart({
  author,
  deletion = false,
  deleted = [],
  children,
}: TheirChangePartProps) {
  const showDeleted = deletion && deleted.length > 0;

  return (
    <ChangeMark
      tone="theirs"
      label={theirLabel(author, deletion)}
      detail={showDeleted && <BodyText>This text is no longer in the document.</BodyText>}
    >
      {showDeleted ? (
        <Box component="del" className={classes.deleted} data-testid="deleted-text">
          <Stack gap="xs">
            {deleted.map((text, index) => (
              // Parts in a fixed order, never moved: the index is their name.
              <MarkdownView key={index} source={text} tables />
            ))}
          </Stack>
        </Box>
      ) : (
        children
      )}
    </ChangeMark>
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
