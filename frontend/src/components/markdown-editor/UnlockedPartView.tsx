/**
 * How an `UnlockedBlock` is drawn inside the editor: the original copy
 * above, read-only, and the editor's copy below, where the person types,
 * with "I have checked this part" and "Put back the original".
 */

import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useMemo } from "react";

import { TextComparison } from "@/components/text-panel";
import { lostWords } from "./blocks";
import classes from "./LockedPart.module.css";
import { UNCHECKED_ERROR, useLockedParts } from "./lockedParts";
import { OriginalCopy } from "./UnlockedBlock";

export default function UnlockedPartView({ node }: ReactNodeViewProps) {
  const parts = useLockedParts();
  const id = Number(node.attrs["blockId"]);
  const opened = parts.block(id)?.block;
  const lost = useMemo(
    () => (opened ? lostWords(opened.text, opened.structure) : []),
    [opened],
  );

  return (
    <NodeViewWrapper data-unlocked-part={id} className={classes.part}>
      <TextComparison
        original={<OriginalCopy text={opened?.text ?? ""} lost={lost} />}
        edited={<NodeViewContent />}
        checked={parts.checked.has(id)}
        onCheckedChange={(checked) => parts.setChecked(id, checked)}
        error={parts.errors.has(id) ? UNCHECKED_ERROR : undefined}
        onPutBack={() => parts.putBack(id)}
        readOnly={parts.readOnly}
      />
    </NodeViewWrapper>
  );
}
