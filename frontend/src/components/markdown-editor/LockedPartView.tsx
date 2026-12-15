/**
 * How a `ProtectedBlock` is drawn inside the editor: the `ProtectedPart`
 * for the block it holds. Nothing in it is part of the editor's own text.
 */

import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";

import classes from "./LockedPart.module.css";
import { useLockedParts } from "./lockedParts";
import ProtectedPart from "./ProtectedPart";

export default function LockedPartView({ node }: ReactNodeViewProps) {
  const parts = useLockedParts();
  const id = Number(node.attrs["blockId"]);
  const opened = parts.block(id)?.block;

  return (
    <NodeViewWrapper contentEditable={false} data-locked-part={id} className={classes.part}>
      <ProtectedPart
        text={opened?.text ?? ""}
        reading={opened?.structure ?? []}
        readOnly={parts.readOnly || opened === undefined}
        onUnlock={() => parts.unlock(id)}
        onDelete={() => parts.remove(id)}
      />
    </NodeViewWrapper>
  );
}
