/**
 * PartVersion Component
 *
 * One version of a part of a document, whole, as a reader shows it, in
 * a `QuotedText`: the text a choice in a `VersionChoice` would keep. A
 * deletion shows the text it deleted, struck through, so a box never says
 * only that something went. A version with no part here that is not a
 * deletion, such as before a part was added, says why in words.
 *
 * @example
 * ```tsx
 * <PartVersion texts={["Three hazards remain open."]} />
 * <PartVersion deleted texts={["See the hazard log."]} />
 * ```
 */

import { Box, Stack } from "@mantine/core";

import { QuotedText } from "@/components/text-panel";
import { BodyText, MarkdownView } from "@/components/typography";
import type { DeletedParts } from "./conflictEditing";
import classes from "./PartVersion.module.css";

export type PartVersionProps =
  | {
      deleted?: false;
      /** The version's parts, as Markdown */
      texts: readonly string[];
      /** Why the version has no part here, which it must say when it has none */
      empty?: string;
    }
  | {
      /** The version deletes the parts, shown struck through */
      deleted: true;
      /** The parts deleted, as Markdown: at least one */
      texts: DeletedParts;
      empty?: never;
    };

/**
 * @throws Error - The version has no part and is not given `empty`: a box
 *   with nothing in it would say nothing.
 */
export default function PartVersion({ deleted = false, texts, empty }: PartVersionProps) {
  const parts = (
    <Stack gap="xs">
      {texts.map((text, index) => (
        // Parts in a fixed order, never moved: the index is their name.
        <MarkdownView key={index} source={text} tables />
      ))}
    </Stack>
  );

  if (deleted) {
    return (
      <QuotedText>
        <Box component="del" className={classes.deleted} data-testid="deleted-text">
          {parts}
        </Box>
      </QuotedText>
    );
  }

  if (texts.length === 0 && empty === undefined) {
    throw new Error("A version with no part here needs saying why.");
  }

  return <QuotedText>{texts.length === 0 ? <BodyText>{empty}</BodyText> : parts}</QuotedText>;
}
