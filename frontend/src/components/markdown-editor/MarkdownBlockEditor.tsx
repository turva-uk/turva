/**
 * "Edit Markdown": the way a technical person changes a locked part
 * without losing the words that unlocking it would lose.
 *
 * `MarkdownBlockEditor` opens the part's exact Markdown in a text box,
 * under a warning. "Done" hands the text back, and "Cancel" the text it
 * opened with. `EditedMarkdownPart` then shows the part as edited: still
 * locked, since only the server can say how the site will read the new
 * text, beside its original, with the same "I have checked this part"
 * tick box as an unlocked part.
 *
 * Offered only from a locked part's "More" menu, so nobody meets
 * Markdown unless they go looking for it.
 */

import { Box, Stack } from "@mantine/core";
import { useEffect, useRef, useState } from "react";

import { ButtonPair } from "@/components/button";
import { TextAreaField } from "@/components/form";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import { GuidanceNote } from "@/components/message-cards";
import { TextComparison } from "@/components/text-panel";
import { OriginalCopy } from "./UnlockedBlock";

export interface MarkdownBlockEditorProps {
  /** The Markdown the text box opens with: the part as stored, or as last edited */
  value: string;
  /** Called with the text box's Markdown when the person chooses "Done" */
  onDone: (markdown: string) => void;
  /** Called when the person chooses "Cancel": nothing they typed is kept */
  onCancel: () => void;
  /**
   * Read-only, as when editing rights go while the box is open: what was
   * typed stays, frozen, and nothing is offered until the rights return.
   */
  readOnly?: boolean;
}

/** One locked part's exact Markdown, in a text box. */
export default function MarkdownBlockEditor({
  value,
  onDone,
  onCancel,
  readOnly = false,
}: MarkdownBlockEditorProps) {
  const [draft, setDraft] = useState(value);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Into the text box: the menu item that was chosen has gone.
    box.current?.querySelector("textarea")?.focus({ preventScroll: true });
  }, []);

  return (
    <Stack gap="md" ref={box} data-markdown-block-editor="">
      <GuidanceNote
        icon={<IconAlertTriangle />}
        colour="warning"
        title="Editing this part's Markdown"
        description="You are editing the Markdown this part is stored as. Turva checks it when you save, but cannot show it formatted until then."
      />
      <TextAreaField
        label="Markdown for this part"
        value={draft}
        onChange={(event) => setDraft(event.currentTarget.value)}
        readOnly={readOnly}
        autosize
        minRows={4}
        spellCheck={false}
      />
      {!readOnly && (
        <ButtonPair acceptLabel="Done" onAccept={() => onDone(draft)} onCancel={onCancel} />
      )}
    </Stack>
  );
}

export interface EditedMarkdownPartProps {
  /** The part's Markdown as stored */
  original: string;
  /** The Markdown the person wrote */
  markdown: string;
  /** Whether "I have checked this part" is ticked */
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Shown under the box, such as when a save was tried with it unticked */
  error?: string;
  /** Open the text box again */
  onEditAgain: () => void;
  /** Throw away the edit, and keep the part as stored */
  onPutBack: () => void;
  /** Read-only: nothing can be changed */
  readOnly?: boolean;
}

/** A locked part whose Markdown was edited: the original, the new Markdown, and the tick box. */
export function EditedMarkdownPart({
  original,
  markdown,
  checked,
  onCheckedChange,
  error,
  onEditAgain,
  onPutBack,
  readOnly = false,
}: EditedMarkdownPartProps) {
  return (
    <Stack gap="md" data-edited-markdown="">
      <GuidanceNote
        icon={<IconAlertTriangle />}
        colour="warning"
        title="This part's Markdown was edited"
        description="Turva shows it formatted once it is saved. Check the new Markdown against the original before you save."
        action={readOnly ? undefined : { label: "Edit Markdown again", onClick: onEditAgain }}
      />
      <TextComparison
        original={<OriginalCopy text={original} lost={[]} />}
        edited={
          <Box>
            <TextAreaField
              label="The Markdown you wrote"
              value={markdown}
              readOnly
              autosize
              minRows={2}
              spellCheck={false}
            />
          </Box>
        }
        checked={checked}
        onCheckedChange={onCheckedChange}
        error={error}
        onPutBack={onPutBack}
        readOnly={readOnly}
      />
    </Stack>
  );
}
