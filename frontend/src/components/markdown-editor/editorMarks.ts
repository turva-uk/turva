/**
 * Whether the safety file's own site shows underline and strikethrough,
 * for what a document editor draws inside itself: a card's copy of a part,
 * and the words unlocking a part would lose. Each reads a part as this
 * file's readers do, so `^^words^^` is underlined only where the site
 * underlines it.
 *
 * Provided by `MarkdownEditor` from its `marks` prop. Outside an editor it
 * is false, the reading of a file whose site shows neither.
 */

import { createContext, useContext } from "react";

export const EditorMarksContext = createContext(false);

/** Whether the editor around this part may make underline and strikethrough. */
export function useEditorMarks(): boolean {
  return useContext(EditorMarksContext);
}

/**
 * Whether the safety file's own site draws a callout as a box, so a card
 * and the words unlocking a part would lose read `!!! note` as its readers
 * do. Provided by `MarkdownEditor` from its `callouts` prop. Outside an
 * editor it is true, the reading of a file made before 21 December 2026.
 */
export const EditorCalloutsContext = createContext(true);

/** Whether the file around this part draws a callout as a box. */
export function useEditorCallouts(): boolean {
  return useContext(EditorCalloutsContext);
}
