/**
 * CarriedChangePart Component
 *
 * One of the person's own changes, carried over onto a newer version that
 * somebody else saved first. Nobody else changed this part, but the
 * document round it may have moved on, so the person checks their change
 * still fits and decides it before saving: one decision for this part
 * alone, never a bulk one. It is drawn as `ClashPart` is, on `VersionChoice`,
 * so every decision in a document looks the same, and as `FieldClash` is
 * for a form's field: "Choose which to keep", with three choices.
 *
 * - **Keep your change** saves the change exactly as the person sent it.
 * - **Undo your change** keeps the newer version's text instead, which is
 *   the text the person opened, since nobody else changed it.
 * - **Edit your change** opens the change under the choices. Offered only
 *   when the editor can show the change formatted, and never for a
 *   deletion, which leaves nothing to edit. A deletion's choices say
 *   "deletion".
 *
 * Each version is shown whole, in a grey box under its choice, and
 * choosing another option changes the decision. Drawn inside the document
 * editor by its view.
 *
 * @example
 * ```tsx
 * <CarriedChangePart
 *   decision="undecided"
 *   texts={["Your paragraph."]}
 *   replaced={["The paragraph you changed."]}
 *   canEdit
 *   onKeep={keep}
 *   onDrop={drop}
 *   onEdit={edit}
 * />
 * ```
 */

import type { ReactNode } from "react";

import {
  VersionChoice,
  type VersionChoiceOption,
  type VersionChoiceValue,
} from "@/components/version-card";
import { type Decision, someParts } from "./conflictEditing";
import PartVersion from "./PartVersion";

const CHOICES: Readonly<Record<Decision, VersionChoiceValue | null>> = {
  undecided: null,
  kept: "mine",
  dropped: "theirs",
  edited: "edit",
};

export interface CarriedChangePartProps {
  /** What the person has decided for this change so far */
  decision: Decision;
  /** The change's parts, as Markdown, as the person wrote them. Empty for a deletion. */
  texts: readonly string[];
  /** The newer version's parts the change replaces, as Markdown */
  replaced: readonly string[];
  /** Whether editing is offered */
  canEdit: boolean;
  /** Read-only: the change is shown, and nothing is offered */
  readOnly?: boolean;
  onKeep: () => void;
  onDrop: () => void;
  onEdit: () => void;
  /** Shown under the choices, such as when a save was tried before choosing */
  error?: string;
  /** The editor's copy of the change, while the person edits it */
  children?: ReactNode;
}

export default function CarriedChangePart({
  decision,
  texts,
  replaced,
  canEdit,
  readOnly = false,
  onKeep,
  onDrop,
  onEdit,
  error,
  children,
}: CarriedChangePartProps) {
  const deleted = texts.length === 0;
  const mineBox = deleted ? deletionBox(replaced) : <PartVersion texts={texts} />;
  const newerBox = <PartVersion texts={replaced} empty="Nothing: your change adds this part" />;
  const what = deleted ? "deletion" : "change";
  const options: VersionChoiceOption[] = [
    { value: "mine", label: `Keep your ${what}`, detail: mineBox },
    // Nobody else changed the part, so undoing gives back the text opened.
    { value: "theirs", label: `Undo your ${what}`, detail: newerBox },
  ];
  // A deletion has nothing left to edit.
  if (canEdit && !deleted) options.push({ value: "edit", label: "Edit your change" });

  const choose: Record<VersionChoiceValue, () => void> = {
    mine: onKeep,
    theirs: onDrop,
    edit: onEdit,
  };

  return (
    <VersionChoice
      description={`Somebody saved a newer version of this document after you opened it. Nobody else changed this part, but check your ${what} still fits the document around it.`}
      options={options}
      choice={CHOICES[decision]}
      onChoose={(value) => choose[value]()}
      error={error}
      inDocument
      readOnly={
        readOnly
          ? {
              heading: deleted ? "You deleted this part" : "You changed this part",
              text: "Somebody else saved a newer version after you opened it. Editing is no longer available, so no choice can be made.",
              versions: [
                { label: deleted ? "Your deletion" : "Your change", content: mineBox },
                { label: "Before your change", content: newerBox },
              ],
            }
          : undefined
      }
      data-testid="carried-change-part"
    >
      {children}
    </VersionChoice>
  );
}

/**
 * A deletion's box: the text deleted, struck through. Nobody else changed
 * the part, so the text it replaces is the text deleted.
 *
 * @throws Error - The deletion replaces no part, so there is nothing to show.
 */
function deletionBox(replaced: readonly string[]) {
  const parts = someParts(replaced);
  if (parts === null) throw new Error("A deletion needs the text it deleted.");

  return <PartVersion deleted texts={parts} />;
}
