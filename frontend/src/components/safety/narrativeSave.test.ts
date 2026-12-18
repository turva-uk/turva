import { describe, expect, it, vi } from "vitest";

import type { DocumentDraft } from "@/components/markdown-editor";
import {
  DocumentIntegrityError,
  UncheckedPartsError,
  type SaveEntry,
} from "@/components/markdown-editor/blocks";
import { SAMPLE_NARRATIVE } from "@/test/safetyFile";

import { narrativeSave } from "./narrativeSave";

const ENTRIES: SaveEntry[] = [{ kept: 0, hash: "fictional hash 0" }];

/** A stand-in for what the editor hands back. */
function draft(
  changed: boolean,
  prepareSave: () => SaveEntry[] = () => ENTRIES,
): DocumentDraft {
  return { changed, undecided: 0, prepareSave: vi.fn(prepareSave) };
}

describe("narrativeSave", () => {
  it("leaves out a narrative nobody changed, without preparing a save", () => {
    const unchanged = draft(false);

    expect(narrativeSave(SAMPLE_NARRATIVE, unchanged)).toEqual({ kind: "send" });
    expect(unchanged.prepareSave).not.toHaveBeenCalled();
  });

  it("leaves out a narrative before its editor opens", () => {
    expect(narrativeSave(SAMPLE_NARRATIVE, null)).toEqual({ kind: "send" });
  });

  it("leaves out a narrative Turva could not open for editing", () => {
    expect(narrativeSave({ blocks: null, unavailable: "Too large." }, draft(true))).toEqual({
      kind: "send",
    });
  });

  it("sends a changed narrative's parts", () => {
    expect(narrativeSave(SAMPLE_NARRATIVE, draft(true))).toEqual({
      kind: "send",
      entries: ENTRIES,
    });
  });

  it("stops on an unticked part, which the editor has already shown", () => {
    const unticked = draft(true, () => {
      throw new UncheckedPartsError([4]);
    });

    expect(narrativeSave(SAMPLE_NARRATIVE, unticked)).toEqual({ kind: "stop" });
  });

  it("refuses a save the browser cannot prove, saying why", () => {
    const unprovable = draft(true, () => {
      throw new DocumentIntegrityError("A fictional reason.", [2]);
    });

    expect(narrativeSave(SAMPLE_NARRATIVE, unprovable)).toEqual({
      kind: "refused",
      failure: { kind: "not-saved", detail: "A fictional reason.", saysWhatToDo: false },
    });
  });
});
