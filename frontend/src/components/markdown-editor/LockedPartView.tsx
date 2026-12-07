/**
 * How a `ProtectedBlock` is drawn inside the editor: the `ProtectedPart`
 * for the block it holds, or, once "Edit Markdown" is chosen, its
 * Markdown in a text box, then the part as edited. Nothing in it is part
 * of the editor's own text.
 */

import { Box } from "@mantine/core";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useEffect, useRef } from "react";

import { UNCHECKED_ERROR, useLockedParts } from "./lockedParts";
import MarkdownBlockEditor, { EditedMarkdownPart } from "./MarkdownBlockEditor";
import ProtectedPart from "./ProtectedPart";

export default function LockedPartView({ node }: ReactNodeViewProps) {
  const parts = useLockedParts();
  const id = Number(node.attrs["blockId"]);
  const opened = parts.block(id)?.block;
  const edited = parts.markdown.get(id);
  // Kept open while read-only, frozen, so Markdown typed in it outlives
  // editing rights that come and go.
  const editing = parts.editingMarkdown.has(id) && opened !== undefined;
  const part = useRef<HTMLDivElement>(null);
  const returning = useRef(false);

  useEffect(() => {
    if (!returning.current) return;
    returning.current = false;
    // Back from the text box, whose buttons have gone: to the tick box
    // once there is one, as the next thing to do, or to the part's first
    // button, so a keyboard user carries on from where they were.
    const control =
      part.current?.querySelector<HTMLElement>("input[type='checkbox']") ??
      part.current?.querySelector<HTMLElement>("button");

    control?.focus({ preventScroll: true });
  });

  const finish = (markdown: string | null) => {
    returning.current = true;
    parts.finishMarkdown(id, markdown);
  };

  return (
    <NodeViewWrapper contentEditable={false} data-locked-part={id}>
      <Box ref={part}>
        {editing && (
          <MarkdownBlockEditor
            value={edited ?? opened?.text ?? ""}
            onDone={finish}
            onCancel={() => finish(null)}
            readOnly={parts.readOnly}
          />
        )}
        {!editing && edited !== undefined && (
          <EditedMarkdownPart
            original={opened?.text ?? ""}
            markdown={edited}
            checked={parts.checked.has(id)}
            onCheckedChange={(checked) => parts.setChecked(id, checked)}
            error={parts.errors.has(id) ? UNCHECKED_ERROR : undefined}
            onEditAgain={() => parts.editMarkdown(id)}
            onPutBack={() => parts.putBack(id)}
            readOnly={parts.readOnly}
          />
        )}
        {!editing && edited === undefined && (
          <ProtectedPart
            text={opened?.text ?? ""}
            reading={opened?.structure ?? []}
            readOnly={parts.readOnly || opened === undefined}
            onUnlock={() => parts.unlock(id)}
            onDelete={() => parts.remove(id)}
            onEditMarkdown={() => parts.editMarkdown(id)}
          />
        )}
      </Box>
    </NodeViewWrapper>
  );
}
