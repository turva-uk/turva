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
 * `PartChoice`, as `CarriedChangePart` is, so every decision in a document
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
import { type ClashSide, type Decision, savedAt } from "./conflictEditing";
import PartChoice, {
  type PartChoiceOption,
  type PartChoiceValue,
  PartVersion,
} from "./PartChoice";

const CHOICES: Readonly<Record<Decision, PartChoiceValue | null>> = {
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
  /** The save that last changed it, or null when Turva cannot say */
  author: SavedChange | null;
  /** Whether the person's version can be opened to edit */
  canEdit: boolean;
  /** Read-only: the clash is shown, and nothing is offered */
  readOnly?: boolean;
  onUseNewer: () => void;
  onUseMine: () => void;
  onEdit: () => void;
  /** The editor's copy of the person's version, while they edit it */
  children?: ReactNode;
}

export default function ClashPart({
  decision,
  newer,
  mine,
  author,
  canEdit,
  readOnly = false,
  onUseNewer,
  onUseMine,
  onEdit,
  children,
}: ClashPartProps) {
  const words = wording(author, {
    theyDeleted: newer.length === 0,
    youDeleted: mine.length === 0,
  });
  const mineBox = <PartVersion texts={mine.map((side) => side.text)} />;
  const newerBox = <PartVersion texts={newer.map((side) => side.text)} />;
  const options: PartChoiceOption[] = [
    { value: "mine", label: words.keepMine, detail: mineBox },
    { value: "theirs", label: words.keepTheirs, detail: newerBox },
  ];
  if (canEdit) options.push({ value: "edit", label: words.edit });

  const choose: Record<PartChoiceValue, () => void> = {
    mine: onUseMine,
    theirs: onUseNewer,
    edit: onEdit,
  };

  return (
    <PartChoice
      description={words.ask}
      options={options}
      choice={CHOICES[decision]}
      onChoose={(value) => choose[value]()}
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
    </PartChoice>
  );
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
