/**
 * PartVersion Component
 *
 * One version of a part of a document, whole, in a `QuotedText`: the text
 * a choice in a `VersionChoice` would keep. Each part is drawn as the
 * editor draws it, with the editor's own schema, so a table or a list
 * reads the same in a card as in the document around it. A part
 * the editor would lock is shown as the document's locked part shows it,
 * Turva's note over the text in a grey box, never half drawn. Nothing in
 * a card can be typed into or focused.
 *
 * A deletion shows the text it deleted, struck through, so a box never
 * says only that something went. Each part is struck on its own, so
 * Turva's note over a locked part is never struck with it. A version with no part here that is not
 * a deletion, such as before a part was added, says why in words.
 *
 * @example
 * ```tsx
 * <PartVersion texts={["Three hazards remain open."]} />
 * <PartVersion deleted texts={["See the hazard log."]} />
 * ```
 */

import { Box, Stack, Typography } from "@mantine/core";
import type { JSONContent } from "@tiptap/core";
import { type ReactNode, useLayoutEffect, useMemo, useRef } from "react";

import { QuotedText } from "@/components/text-panel";
import { BodyText } from "@/components/typography";
import { cardContent } from "./blocks";
import { drawnPart } from "./cardDrawing";
import { useEditorCallouts, useEditorMarks } from "./editorMarks";
import type { DeletedParts } from "./conflictEditing";
import LockedText, { LOCKED_NOTE, PartSource } from "./LockedText";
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
  if (!deleted && texts.length === 0 && empty === undefined) {
    throw new Error("A version with no part here needs saying why.");
  }

  if (texts.length === 0)
    return (
      <QuotedText>
        <BodyText>{empty}</BodyText>
      </QuotedText>
    );

  return (
    <QuotedText>
      <Stack gap="xs">
        {texts.map((text, index) => (
          // Parts in a fixed order, never moved: the index is their name.
          <EditorPart key={index} text={text} deleted={deleted} />
        ))}
      </Stack>
    </QuotedText>
  );
}

/** The text of a deleted part, struck through; any other part's, as it is. */
function Struck({ deleted, children }: { deleted: boolean; children: ReactNode }) {
  if (!deleted) return children;

  return (
    <Box component="del" className={classes.deleted} data-testid="deleted-text">
      {children}
    </Box>
  );
}

/** One part, as the editor draws it, or as a locked part, its source, when it would lock it. */
function EditorPart({ text, deleted }: { text: string; deleted: boolean }) {
  // Proven once for each text: it reads the part into an editor nobody sees.
  const marks = useEditorMarks();
  const callouts = useEditorCallouts();
  const content = useMemo(() => cardContent(text, marks, callouts), [text, marks, callouts]);

  if (content === null) {
    return (
      <LockedText note={LOCKED_NOTE}>
        <Struck deleted={deleted}>
          <PartSource text={text} />
        </Struck>
      </LockedText>
    );
  }

  return (
    <Struck deleted={deleted}>
      <DrawnPart content={content} />
    </Struck>
  );
}

/** The editor's elements for a part, put in place as plain elements. */
function DrawnPart({ content }: { content: JSONContent }) {
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    box.current?.replaceChildren(drawnPart(content));
  }, [content]);

  return <Typography ref={box} className={classes.drawn} data-testid="drawn-part" />;
}
