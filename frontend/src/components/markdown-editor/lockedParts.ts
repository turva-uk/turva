/**
 * What the editor's locked and unlocked parts need from the editor round
 * them: the block each one holds, and the actions on it. The parts are
 * drawn inside the editor's document, so they reach these through React
 * context rather than props.
 */

import { createContext, useContext } from "react";

import type { ClassifiedBlock } from "./blocks";

export interface LockedParts {
  /** True when the person may read the document but not change it */
  readOnly: boolean;
  /** The opened block a part holds, by its id */
  block: (id: number) => ClassifiedBlock | undefined;
  /** The unlocked and Markdown-edited parts whose "I have checked this part" box is ticked */
  checked: ReadonlySet<number>;
  /** The unlocked parts a save was refused for, because their box was not ticked */
  errors: ReadonlySet<number>;
  /** Open a locked part in the editor, beneath its original */
  unlock: (id: number) => void;
  /** Delete a locked part from the document */
  remove: (id: number) => void;
  /** Throw away an unlocked or Markdown-edited part's edits and lock it again */
  putBack: (id: number) => void;
  /** Tick or untick an unlocked part's box */
  setChecked: (id: number, checked: boolean) => void;
  /** The locked parts whose Markdown was edited, with the Markdown written */
  markdown: ReadonlyMap<number, string>;
  /** The locked parts whose Markdown text box is open */
  editingMarkdown: ReadonlySet<number>;
  /** Open a locked part's Markdown in a text box */
  editMarkdown: (id: number) => void;
  /** Close the text box: with the Markdown written on "Done", or null on "Cancel" */
  finishMarkdown: (id: number, markdown: string | null) => void;
}

export const LockedPartsContext = createContext<LockedParts | null>(null);

/** The editor round a locked or unlocked part. Only ever drawn inside one. */
export function useLockedParts(): LockedParts {
  const parts = useContext(LockedPartsContext);

  if (parts === null) throw new Error("A locked part is drawn outside its editor");

  return parts;
}

/** Shown beside a tick box when a save was tried with it unticked. */
export const UNCHECKED_ERROR = "Tick this box once you have checked this part.";

/**
 * Move to the "I have checked this part" box of the first unlocked
 * narrative inside `container`, as a form moves to its first error.
 */
export function focusUncheckedNarrative(container: HTMLElement): void {
  container
    .querySelector<HTMLInputElement>("[data-unlocked-narrative] input[type='checkbox']")
    ?.focus();
}

/** A form's problem while an unlocked narrative's box is unticked. */
export const NARRATIVE_UNCHECKED =
  'Tick "I have checked this part" under the narrative you unlocked, then save again.';
