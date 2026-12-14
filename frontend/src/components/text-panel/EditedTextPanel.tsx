/**
 * EditedTextPanel Component
 *
 * The copy of a text a person is editing, in an outlined `TextPanel`
 * labelled "Edited text". It takes no label or variant of its own, so every
 * screen that compares two copies shows the edited one the same way.
 *
 * @example
 * ```tsx
 * <EditedTextPanel>
 *   <MarkdownEditor label="Part 3" value={draft} onChange={setDraft} />
 * </EditedTextPanel>
 * ```
 */

import type { ReactNode } from "react";

import TextPanel from "./TextPanel";

export interface EditedTextPanelProps {
  /** The editor holding the copy being changed */
  children: ReactNode;
}

export default function EditedTextPanel({ children }: EditedTextPanelProps) {
  return (
    <TextPanel label="Edited text" variant="outlined">
      {children}
    </TextPanel>
  );
}
