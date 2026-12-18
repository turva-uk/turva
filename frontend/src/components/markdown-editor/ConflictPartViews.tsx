/**
 * How the conflict's parts are drawn inside the document editor: each one
 * reads its change from `ConflictPartsContext` and draws the component for
 * it, `CarriedChangePart` or `TheirChangePart`.
 */

import { NodeViewContent, NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { useEffect, useRef, type ReactNode } from "react";

import CarriedChangePart from "./CarriedChangePart";
import ClashPart from "./ClashPart";
import classes from "./ConflictPartViews.module.css";
import { carriedTexts, CHOOSE_WHICH_TO_KEEP } from "./conflictEditing";
import { useConflictParts } from "./conflictParts";
import TheirChangePart from "./TheirChangePart";

function changeIdOf(node: ReactNodeViewProps["node"]): number {
  return Number(node.attrs["changeId"]);
}

/** A carried-over change or a clash, undecided, kept or dropped: drawn whole. */
export function CarriedChangeView({ node }: ReactNodeViewProps) {
  return <CarriedView id={changeIdOf(node)} />;
}

/** A carried-over change the person is editing: its parts, in the editor. */
export function CarriedEditView({ node }: ReactNodeViewProps) {
  return (
    <CarriedView id={changeIdOf(node)}>
      <NodeViewContent />
    </CarriedView>
  );
}

function CarriedView({ id, children }: { id: number; children?: ReactNode }) {
  const parts = useConflictParts();
  const change = parts.carried(id);
  const decision = parts.decision(id);
  // Once a save was tried, each change still undecided says so, until chosen.
  const error = parts.saveTried && decision === "undecided" ? CHOOSE_WHICH_TO_KEEP : undefined;
  const wrapper = useRef<HTMLDivElement>(null);
  const { focusVersion, takeFocus } = parts;

  // Taken once, so a view drawn again later never pulls focus back. The
  // part may have been drawn again, so focus goes back to its chosen option.
  useEffect(() => {
    if (takeFocus(id)) {
      wrapper.current?.querySelector<HTMLElement>('input[type="radio"]:checked')?.focus();
    }
  }, [focusVersion, takeFocus, id]);

  return (
    <NodeViewWrapper
      ref={wrapper}
      className={classes.part}
      data-carried-change={id}
      data-decision={decision}
    >
      {change?.clash && (
        <ClashPart
          decision={decision}
          newer={change.clash.newer}
          mine={change.clash.mine}
          deleted={change.clash.deleted}
          author={parts.commit(change.clash.author)}
          canEdit={change.editable}
          readOnly={parts.readOnly}
          onUseNewer={() => parts.drop(id)}
          onUseMine={() => parts.keep(id)}
          onEdit={() => parts.edit(id)}
          error={error}
        >
          {children}
        </ClashPart>
      )}
      {change && !change.clash && (
        <CarriedChangePart
          decision={decision}
          texts={carriedTexts(change)}
          replaced={change.covers.map((each) => each.block.text)}
          canEdit={change.editable}
          readOnly={parts.readOnly}
          onKeep={() => parts.keep(id)}
          onDrop={() => parts.drop(id)}
          onEdit={() => parts.edit(id)}
          error={error}
        >
          {children}
        </CarriedChangePart>
      )}
    </NodeViewWrapper>
  );
}

/** Somebody else's change: the newer version's parts, edited as usual. */
export function TheirChangeView({ node }: ReactNodeViewProps) {
  const parts = useConflictParts();
  const change = parts.theirs(changeIdOf(node));

  return (
    <NodeViewWrapper className={classes.part} data-their-change={changeIdOf(node)}>
      <TheirChangePart author={parts.commit(change?.author ?? null)}>
        <NodeViewContent />
      </TheirChangePart>
    </NodeViewWrapper>
  );
}

/** Where somebody else deleted parts. */
export function TheirDeletionView({ node }: ReactNodeViewProps) {
  const parts = useConflictParts();
  const change = parts.theirs(changeIdOf(node));

  // The deletion's node and its change are made together as the document
  // opens, so one without the other is a fault, never a card with no text.
  if (change?.deletion !== true) {
    throw new Error(`No deletion ${changeIdOf(node)} to show in the document.`);
  }

  return (
    <NodeViewWrapper
      className={classes.part}
      data-their-change={changeIdOf(node)}
      contentEditable={false}
    >
      <TheirChangePart author={parts.commit(change.author)} deletion deleted={change.deleted} />
    </NodeViewWrapper>
  );
}
