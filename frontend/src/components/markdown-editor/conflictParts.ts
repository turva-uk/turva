/**
 * What the conflict's parts need from the editor round them: each change,
 * who made it, the person's decisions, and the actions on them. The parts
 * are drawn inside the editor's document, so they reach these through
 * React context rather than props, as the locked parts do.
 */

import { createContext, useContext } from "react";

import type { SavedChange } from "@/api/types";
import type { CarriedChange, Decision, TheirChange } from "./conflictEditing";

export interface ConflictParts {
  /** True when the person may read the document but not change it */
  readOnly: boolean;
  /** A carried-over change, by its number */
  carried: (id: number) => CarriedChange | undefined;
  /** Somebody else's change, by its number */
  theirs: (id: number) => TheirChange | undefined;
  /** What the person has decided for a carried-over change */
  decision: (id: number) => Decision;
  /** Whether a save was refused while a change was undecided, so each still undecided says so */
  saveTried: boolean;
  /** The save at this index in `changed_since.commits`, or null */
  commit: (index: number | null) => SavedChange | null;
  /** Changes each time focus is asked for on a change's first button */
  focusVersion: number;
  /** Whether focus was asked for on this change's chosen option: true once per request */
  takeFocus: (id: number) => boolean;
  keep: (id: number) => void;
  drop: (id: number) => void;
  edit: (id: number) => void;
}

export const ConflictPartsContext = createContext<ConflictParts | null>(null);

/** The editor round a conflict's part. Only ever drawn inside one. */
export function useConflictParts(): ConflictParts {
  const parts = useContext(ConflictPartsContext);

  if (parts === null) throw new Error("A conflict's part is drawn outside its editor");

  return parts;
}
