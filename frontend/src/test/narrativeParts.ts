/**
 * Steps for tests of a narrative edited part by part, as `HazardForm` and
 * `MitigationForm` edit it. The draft is changed by deleting a locked
 * part, which jsdom can do exactly, where typing into the editor's
 * formatted text needs a browser; the stories type for real.
 */

import { screen, waitFor, within } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import userEvent from "@testing-library/user-event";
import { expect } from "vitest";

import type { SaveEntry } from "@/components/markdown-editor/blocks";
export { SAMPLE_NARRATIVE } from "./safetyFile";

/** A locked part, once its note has been drawn. */
export async function lockedPart(id: number): Promise<HTMLElement> {
  return waitFor(() => {
    const part = document.querySelector<HTMLElement>(`[data-locked-part="${String(id)}"]`);

    if (!part) throw new Error(`No locked part ${String(id)}`);

    return part;
  });
}

/** Changes the draft: deletes a locked part, confirming it. */
export async function deletePart(id: number): Promise<void> {
  await userEvent.click(
    within(await lockedPart(id)).getByRole("button", { name: "Delete this part" }),
  );
  await userEvent.click(
    within(await screen.findByRole("dialog", { name: "Delete this part?" })).getByRole(
      "button",
      { name: "Delete this part" },
    ),
  );
  await waitFor(() =>
    expect(document.querySelector(`[data-locked-part="${String(id)}"]`)).toBeNull(),
  );
}

/** Unlocks a locked part for editing, confirming it. */
export async function unlockPart(id: number): Promise<void> {
  await userEvent.click(
    within(await lockedPart(id)).getByRole("button", { name: "Unlock to edit" }),
  );
  await userEvent.click(await screen.findByRole("button", { name: "Unlock and edit" }));
}

/** The editor on the page, as Tiptap marks its element. */
export function theEditor(): Editor {
  const dom = document.querySelector(".ProseMirror");

  if (dom === null || !("editor" in dom) || !(dom.editor instanceof Editor)) {
    throw new Error("No editor on the page");
  }

  return dom.editor;
}

/** Each entry of a save, as the id it keeps or "written". */
export function keptOrWritten(entries: readonly SaveEntry[] | undefined): (number | string)[] {
  return (entries ?? []).map((entry) => ("kept" in entry ? entry.kept : "written"));
}
