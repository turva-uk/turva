/**
 * ClashPart Component
 *
 * A part of a document the person and somebody else both changed, in
 * different ways, while the person was editing it. It is drawn as
 * `FieldClash` is for one field of a form, and asks the same question,
 * "Choose which to keep", with three choices: keep your version, keep the
 * newer saved version, or edit your version. Each version is shown whole,
 * as a reader shows it, in a grey box under its choice. One decision is
 * for this part alone, never a bulk one, and choosing another option
 * changes it.
 *
 * Editing is for when neither version is right as it stands. The part
 * then shows under the choices in the editor, holding the person's own
 * version to change as they like, as `FieldClash`'s field does. A version
 * of the person's holding a locked part the newer version no longer has
 * cannot be opened that way, so only the two versions are offered.
 *
 * Read-only, it shows both versions and allows no choice. Built on
 * `VersionChoice`, as `CarriedChangePart` is, so every decision in a document
 * looks the same. Drawn inside the document editor by its view.
 *
 * @example
 * ```tsx
 * <ClashPart
 *   decision="undecided"
 *   newer={[side("Two hazards remain open.")]}
 *   mine={[side("Three hazards remain open.")]}
 *   author={commit}
 *   canEdit
 *   onUseNewer={useNewer}
 *   onUseMine={useMine}
 *   onEdit={edit}
 * />
 * ```
 */

import type { ReactNode } from "react";

import type { SavedChange } from "@/api/types";
import {
  VersionChoice,
  type VersionChoiceOption,
  type VersionChoiceValue,
} from "@/components/version-card";
import { type ClashSide, type Decision, type DeletedParts, savedAt } from "./conflictEditing";
import PartVersion from "./PartVersion";

const CHOICES: Readonly<Record<Decision, VersionChoiceValue | null>> = {
  undecided: null,
  kept: "mine",
  dropped: "theirs",
  edited: "edit",
};

export interface ClashPartProps {
  /** What the person has decided so far: "kept" uses theirs, "dropped" the newer version */
  decision: Decision;
  /** The newer version's parts. Empty when the other person deleted the part. */
  newer: readonly ClashSide[];
  /** The person's parts. Empty when they deleted the part. */
  mine: readonly ClashSide[];
  /** The parts as the person opened them, shown struck through on a side that deleted them */
  deleted: DeletedParts | null;
  /** The save that last changed it, or null when Turva cannot say */
  author: SavedChange | null;
  /** Whether the person's version can be opened to edit */
  canEdit: boolean;
  /** Read-only: the clash is shown, and nothing is offered */
  readOnly?: boolean;
  onUseNewer: () => void;
  onUseMine: () => void;
  onEdit: () => void;
  /** Shown under the choices, such as when a save was tried before choosing */
  error?: string;
  /** The editor's copy of the person's version, while they edit it */
  children?: ReactNode;
}

export default function ClashPart({
  decision,
  newer,
  mine,
  deleted,
  author,
  canEdit,
  readOnly = false,
  onUseNewer,
  onUseMine,
  onEdit,
  error,
  children,
}: ClashPartProps) {
  const words = wording(author, {
    theyDeleted: newer.length === 0,
    youDeleted: mine.length === 0,
  });
  const mineBox = versionBox(mine, deleted);
  const newerBox = versionBox(newer, deleted);
  const options: VersionChoiceOption[] = [
    { value: "mine", label: words.keepMine, detail: mineBox },
    { value: "theirs", label: words.keepTheirs, detail: newerBox },
  ];
  if (canEdit) options.push({ value: "edit", label: words.edit });

  const choose: Record<VersionChoiceValue, () => void> = {
    mine: onUseMine,
    theirs: onUseNewer,
    edit: onEdit,
  };

  return (
    <VersionChoice
      description={words.ask}
      options={options}
      choice={CHOICES[decision]}
      onChoose={(value) => choose[value]()}
      error={error}
      inDocument
      readOnly={
        readOnly
          ? {
              heading: words.heading,
              text: words.readOnly,
              versions: [
                { label: words.mineLabel, content: mineBox },
                { label: words.theirsLabel, content: newerBox },
              ],
            }
          : undefined
      }
      data-testid="clash-part"
    >
      {children}
    </VersionChoice>
  );
}

/**
 * One side's box: its parts, or, where it deleted the part, the text it
 * deleted struck through.
 *
 * @throws Error - The side deleted the part, and the text deleted is missing.
 */
function versionBox(sides: readonly ClashSide[], deleted: DeletedParts | null) {
  if (sides.length > 0) return <PartVersion texts={sides.map((side) => side.text)} />;
  if (deleted === null) throw new Error("A deletion in a clash needs the text it deleted.");

  return <PartVersion deleted texts={deleted} />;
}

/** What the clash says, for a save by somebody else or by the person themselves. */
function wording(
  author: SavedChange | null,
  { theyDeleted, youDeleted }: { theyDeleted: boolean; youDeleted: boolean },
) {
  const when = author ? ` on ${savedAt(author)}` : "";
  const yours = youDeleted ? "deleted this part" : "changed this part";

  if (author?.by_you) {
    const elsewhere = theyDeleted ? "deleted it" : "saved a different change to it";

    return {
      heading: "You changed this part in two places",
      mineLabel: "This version",
      theirsLabel: "The version you saved",
      keepMine: "Keep this version",
      keepTheirs: "Keep the version you saved",
      edit: "Edit this version",
      ask: `You ${yours} here, and you also ${elsewhere} elsewhere${when}, after you opened it.`,
      readOnly: `You also ${elsewhere} elsewhere${when}, after you opened it. Editing is no longer available, so no choice can be made.`,
    };
  }

  const name = author?.author_name.trim();
  const who = name || "somebody else";
  const theirs = theyDeleted ? "deleted it" : "saved a change to it";

  return {
    heading: "You both changed this part",
    mineLabel: "Your version",
    theirsLabel: author ? `${who}'s version` : "The newer version",
    keepMine: "Keep your version",
    keepTheirs: author ? `Keep ${who}'s version` : "Keep the newer version",
    edit: "Edit your version",
    ask: `You ${yours}, and ${who} ${theirs}${when}, after you opened it.`,
    readOnly: `${name || "Somebody else"} ${theirs}${when}, after you opened it. Editing is no longer available, so no choice can be made.`,
  };
}
