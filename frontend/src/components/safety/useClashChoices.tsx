/**
 * useClashChoices Hook
 *
 * Which version the person keeps for each field of a reopened hazard or
 * mitigation form that they and somebody else both changed (#260). The
 * hazard form and the mitigation form share it, so both behave the same.
 *
 * A field both changed shows only its `FieldClash` card, in the field's
 * own place, until the form is saved. Keeping either version puts it in
 * the draft as it is. Editing your version puts your version in the draft
 * and shows the field in the card, to change as the person likes, for
 * when neither version is right as it stands.
 *
 * What the person typed is kept when they switch to another choice, and
 * comes back if they switch to editing again, so a click never loses it.
 *
 * It holds the choices and the edits set aside. The form keeps the
 * values, and `choose` hands back the version to show through the form's
 * own setter.
 *
 * @example
 * const clashes = useClashChoices<HazardFormField>(settlements);
 * clashes.choose("cause", "edit", settlement, value.cause, (next) => set("cause", next));
 */

import { useRef, useState } from "react";

import type { ClashChoice } from "./FieldClash";

/** The two versions of one field both people changed. */
export interface ClashSides<V> {
  mine: V;
  theirs: V;
}

/** A field's settlement, as far as this hook needs it. */
interface SettledField<F extends string> {
  field: F;
  kind: "theirs" | "clash";
}

export interface ClashChoices<F extends string> {
  /** The choice made for each clash so far */
  choices: Partial<Record<F, ClashChoice>>;
  /** Whether both changed a field, so it shows as a choice until the form is saved */
  clashed: (field: F) => boolean;
  /**
   * Choose for a field, and put the version to show in the draft through
   * `set`. `current` is the field's value now, kept if the person was
   * editing it.
   */
  choose: <V>(
    field: F,
    choice: ClashChoice,
    sides: ClashSides<V>,
    current: V,
    set: (value: V) => void,
  ) => void;
}

export function useClashChoices<F extends string>(
  settlements: readonly SettledField<F>[],
): ClashChoices<F> {
  const [choices, setChoices] = useState<Partial<Record<F, ClashChoice>>>({});
  // What the person typed while editing, by field, kept while another
  // choice is made, as the step that puts it back in the draft.
  const edits = useRef(new Map<F, () => void>());

  function clashed(field: F): boolean {
    return settlements.some((each) => each.field === field && each.kind === "clash");
  }

  function choose<V>(
    field: F,
    choice: ClashChoice,
    sides: ClashSides<V>,
    current: V,
    set: (value: V) => void,
  ) {
    if (choices[field] === "edit" && choice !== "edit")
      edits.current.set(field, () => set(current));

    setChoices((all) => ({ ...all, [field]: choice }));

    if (choice === "mine") set(sides.mine);
    if (choice === "theirs") set(sides.theirs);
    if (choice === "edit") {
      const restore = edits.current.get(field);

      if (restore) restore();
      else set(sides.mine);
    }
  }

  return { choices, clashed, choose };
}
