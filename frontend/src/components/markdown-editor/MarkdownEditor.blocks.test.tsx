/**
 * The editor holding a document opened block by block: what it shows, and
 * what a save built from it sends. Locked parts are kept exactly, changed
 * only by unlocking them, and a save is refused until each unlocked part
 * is ticked as checked.
 */

import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { EditorView } from "@tiptap/pm/view";
import userEvent from "@testing-library/user-event";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import {
  DocumentIntegrityError,
  UncheckedPartsError,
  type OpenedBlock,
  type SaveEntry,
} from "./blocks";
import MarkdownEditor, { type DocumentDraft } from "./MarkdownEditor";
import { normalised, structureOf } from "./structure";

const CORPUS = path.resolve(__dirname, "fixtures");

/** A block by hand. The server is taken to read it as the browser does. */
function block(id: number, text: string, overrides: Partial<OpenedBlock> = {}): OpenedBlock {
  return {
    id,
    kind: "paragraph",
    text,
    sha256: `hash ${String(id)}`,
    structure: structureOf(text),
    editable: true,
    ...overrides,
  };
}

/** Editable text, a locked HTML block, and a locked footnote, between more text. */
const DOCUMENT: OpenedBlock[] = [
  block(0, "The first paragraph."),
  block(1, "<div>Kept as it is.</div>", { kind: "html", editable: false }),
  block(2, "The middle paragraph."),
  block(3, "A plain part the server locked.", { editable: false }),
  block(4, "The last paragraph."),
];

/** Open a document, and keep the latest draft the editor hands back. */
function open(blocks: readonly OpenedBlock[] | null = DOCUMENT) {
  const latest: { draft: DocumentDraft | null } = { draft: null };

  renderWithMantine(
    <MarkdownEditor
      label="Clinical safety case report"
      blocks={blocks}
      onDraftChange={(draft) => {
        latest.draft = draft;
      }}
    />,
  );

  return {
    save(): SaveEntry[] {
      if (!latest.draft) throw new Error("The editor has not handed back a draft");

      return latest.draft.prepareSave();
    },
    changed: () => latest.draft?.changed,
  };
}

/** A locked part, once its note has been drawn: node views draw a moment after the editor. */
async function lockedPart(id: number): Promise<HTMLElement> {
  return waitFor(() => {
    const part = document.querySelector<HTMLElement>(`[data-locked-part="${String(id)}"]`);

    if (!part || !within(part).queryByText("This part is locked")) {
      throw new Error(`No locked part ${String(id)}`);
    }

    return part;
  });
}

function unlockedPart(id: number): HTMLElement {
  const part = document.querySelector<HTMLElement>(`[data-unlocked-part="${String(id)}"]`);

  if (!part) throw new Error(`No unlocked part ${String(id)}`);

  return part;
}

async function unlock(id: number): Promise<void> {
  await userEvent.click(
    within(await lockedPart(id)).getByRole("button", { name: "Unlock to edit" }),
  );
  await userEvent.click(await screen.findByRole("button", { name: "Unlock and edit" }));
  await waitFor(() => within(unlockedPart(id)).getByRole("group", { name: "Original text" }));
}

const KEPT = (id: number) => ({
  kept: id,
  hash: `hash ${String(id)}`,
  structure: normalised(structureOf(DOCUMENT[id]?.text ?? "")),
});
const KEPT_LOCKED = (id: number) => ({ kept: id, hash: `hash ${String(id)}` });

describe("a document opened block by block", () => {
  it("shows each locked part under its note, never as Markdown, and cannot be typed into", async () => {
    open();

    const part = await lockedPart(1);

    expect(part).toHaveAttribute("contenteditable", "false");
    expect(within(part).getByText("This part is locked")).toBeInTheDocument();
    expect(part).toHaveTextContent("Kept as it is.");
    expect(
      screen.getByRole("textbox", { name: "Clinical safety case report" }),
    ).toHaveTextContent("The first paragraph.");
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("sends every block untouched as kept, the locked ones with their hash alone", () => {
    const editor = open();

    expect(editor.changed()).toBe(false);
    expect(editor.save()).toEqual([KEPT(0), KEPT_LOCKED(1), KEPT(2), KEPT_LOCKED(3), KEPT(4)]);
  });

  it("asks before deleting a locked part, and keeps it when cancelled", async () => {
    const editor = open();

    await userEvent.click(
      within(await lockedPart(1)).getByRole("button", { name: "Delete this part" }),
    );

    const dialog = await screen.findByRole("dialog", { name: "Delete this part?" });

    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await lockedPart(1)).toBeInTheDocument();
    expect(editor.save()).toEqual([KEPT(0), KEPT_LOCKED(1), KEPT(2), KEPT_LOCKED(3), KEPT(4)]);
  });

  it("deletes only the locked part whose deletion is confirmed", async () => {
    const editor = open();

    await userEvent.click(
      within(await lockedPart(1)).getByRole("button", { name: "Delete this part" }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Delete this part?" })).getByRole(
        "button",
        { name: "Delete this part" },
      ),
    );

    await waitFor(() => expect(document.querySelector('[data-locked-part="1"]')).toBeNull());
    expect(editor.changed()).toBe(true);
    expect(editor.save()).toEqual([KEPT(0), KEPT(2), KEPT_LOCKED(3), KEPT(4)]);
  });

  it("moves into the edited copy once a part is unlocked", async () => {
    open();

    await unlock(3);

    await waitFor(() =>
      expect(
        screen.getByRole("textbox", { name: "Clinical safety case report" }),
      ).toHaveFocus(),
    );
  });

  it("offers no tick and no putting back once read-only, and changes nothing", async () => {
    const latest: { draft: DocumentDraft | null } = { draft: null };
    const editor = (readOnly: boolean) => (
      <MarkdownEditor
        label="Clinical safety case report"
        blocks={DOCUMENT}
        readOnly={readOnly}
        onDraftChange={(draft) => {
          latest.draft = draft;
        }}
      />
    );
    const { rerender } = renderWithMantine(editor(false));

    await unlock(3);
    rerender(editor(true));

    const part = unlockedPart(3);

    await waitFor(() => expect(within(part).getByRole("checkbox")).toBeDisabled());
    expect(within(part).queryByRole("button", { name: "Put back the original" })).toBeNull();
  });

  it("leaves the part locked and its bytes untouched when the pop-up is cancelled", async () => {
    const editor = open();

    await userEvent.click(
      within(await lockedPart(1)).getByRole("button", { name: "Unlock to edit" }),
    );

    const dialog = await screen.findByRole("dialog", { name: "Unlock this part?" });

    expect(dialog).toHaveTextContent("This part uses formatting Turva cannot fully edit.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(await lockedPart(1)).toBeInTheDocument();
    expect(document.querySelector("[data-unlocked-part]")).toBeNull();
    expect(editor.save()).toEqual([KEPT(0), KEPT_LOCKED(1), KEPT(2), KEPT_LOCKED(3), KEPT(4)]);
  });

  it("names, in the pop-up and under the old copy, each word unlocking would lose", async () => {
    open();

    await userEvent.click(
      within(await lockedPart(1)).getByRole("button", { name: "Unlock to edit" }),
    );

    const dialog = await screen.findByRole("dialog", { name: "Unlock this part?" });

    expect(within(dialog).getByTestId("lost-words")).toHaveTextContent(
      "These words cannot be shown in the editor and will be removed:Kept, as, it, is",
    );

    await userEvent.click(within(dialog).getByRole("button", { name: "Unlock and edit" }));
    await waitFor(() => within(unlockedPart(1)).getByRole("group", { name: "Original text" }));

    const original = within(unlockedPart(1)).getByRole("group", { name: "Original text" });

    expect(within(original).getByTestId("lost-words")).toHaveTextContent("Kept, as, it, is");
  });

  it("shows the old copy above the new one, and changes only that part", async () => {
    const editor = open();

    await unlock(3);

    const part = unlockedPart(3);
    const original = within(part).getByRole("group", { name: "Original text" });
    const edited = within(part).getByRole("group", { name: "Edited text" });

    expect(
      original.compareDocumentPosition(edited) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(original).toHaveTextContent("A plain part the server locked.");
    expect(edited).toHaveTextContent("A plain part the server locked.");
    expect(within(original).queryByTestId("lost-words")).toBeNull();
    expect(await lockedPart(1)).toBeInTheDocument();

    await userEvent.click(
      within(part).getByRole("checkbox", { name: "I have checked this part" }),
    );

    expect(editor.save()).toEqual([
      KEPT(0),
      KEPT_LOCKED(1),
      KEPT(2),
      {
        text: "A plain part the server locked.",
        structure: normalised(structureOf("A plain part the server locked.")),
      },
      KEPT(4),
    ]);
  });

  it("refuses a save while a box is unticked, with the error beside it and focus on it", async () => {
    const editor = open();

    await unlock(3);

    let refused: unknown = null;

    act(() => {
      try {
        editor.save();
      } catch (error) {
        refused = error;
      }
    });

    expect(refused).toBeInstanceOf(UncheckedPartsError);
    expect(refused).toBeInstanceOf(DocumentIntegrityError);

    const box = within(unlockedPart(3)).getByRole("checkbox", {
      name: "I have checked this part",
    });

    expect(box).toHaveFocus();
    expect(await within(unlockedPart(3)).findByText(/Tick this box/)).toBeInTheDocument();

    await userEvent.click(box);

    expect(within(unlockedPart(3)).queryByText(/Tick this box/)).toBeNull();
    expect(editor.save()).toHaveLength(5);
  });

  it("puts back the stored part and its lock, and sends it as kept", async () => {
    const editor = open();

    await unlock(3);
    await userEvent.click(within(unlockedPart(3)).getByRole("checkbox"));
    await userEvent.click(
      within(unlockedPart(3)).getByRole("button", { name: "Put back the original" }),
    );

    expect(await lockedPart(3)).toBeInTheDocument();
    expect(document.querySelector("[data-unlocked-part]")).toBeNull();
    expect(editor.save()).toEqual([KEPT(0), KEPT_LOCKED(1), KEPT(2), KEPT_LOCKED(3), KEPT(4)]);

    // Unlocked again, the box starts unticked: putting back forgot the tick.
    await unlock(3);
    expect(within(unlockedPart(3)).getByRole("checkbox")).not.toBeChecked();
  });

  it("does not open a document the server cannot open for editing, and says so", () => {
    open(null);

    expect(screen.getByRole("alert")).toHaveTextContent("This document cannot be edited");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("shows no Markdown for any document in the corpus", async () => {
    const samples = ["samples", "templates", "demo"].flatMap((folder) =>
      readdirSync(path.join(CORPUS, folder))
        .filter((name) => name.endsWith(".blocks.json"))
        .map((name) => path.join(folder, name)),
    );

    for (const sample of samples) {
      const blocks = JSON.parse(
        readFileSync(path.join(CORPUS, sample), "utf8"),
      ) as OpenedBlock[];
      const { unmount } = renderWithMantine(
        <MarkdownEditor label={sample} blocks={blocks} onDraftChange={() => undefined} />,
      );
      const locked = blocks.filter((each) => !each.editable);

      // Every locked part drawn, under its note, before anything is read.
      await waitFor(() =>
        expect(screen.queryAllByText("This part is locked").length).toBeGreaterThanOrEqual(
          locked.length,
        ),
      );

      const shown = screen.getByRole("textbox", { name: sample }).textContent;

      // Formatting written as Markdown: emphasis, a link, a table rule, a
      // heading, a bullet or a callout's marker. Each is drawn, never shown
      // as characters.
      expect(shown, sample).not.toMatch(
        /\*\*\S|\]\(|\|\s*-{3}|(^|\n)#{1,6} |(^|\n)\s*[-*+] \S|!!!|\?\?\?/,
      );
      expect(document.querySelector("textarea"), sample).toBeNull();
      unmount();
    }
  }, 60_000);
});

describe("a callout in a document", () => {
  const CALLOUT = JSON.parse(
    readFileSync(path.join(CORPUS, "samples/callout.blocks.json"), "utf8"),
  ) as OpenedBlock[];

  it("is drawn as a box with its title, and its body is edited like any text", async () => {
    const editor = open(CALLOUT);
    const box = await waitFor(() => {
      const found = document.querySelector<HTMLElement>("[data-callout='note']");

      if (!found) throw new Error("No callout drawn");

      return found;
    });

    expect(box).toHaveTextContent("Check the dose");
    expect(box).toHaveTextContent("Before every clinic.");
    expect(screen.queryByText("This part is locked")).toBeNull();
    expect(editor.save().every((entry) => "kept" in entry)).toBe(true);
  });
});

describe("editing a locked part's Markdown", () => {
  async function moreMenu(id: number): Promise<void> {
    await userEvent.click(
      within(await lockedPart(id)).getByRole("button", { name: "More for this locked part" }),
    );
  }

  async function editMarkdown(id: number): Promise<HTMLTextAreaElement> {
    await moreMenu(id);
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: "Edit Markdown (for people who know Markdown)",
      }),
    );

    return screen.findByRole<HTMLTextAreaElement>("textbox", {
      name: "Markdown for this part",
    });
  }

  function part(id: number): HTMLElement {
    const found = document.querySelector<HTMLElement>(`[data-locked-part="${String(id)}"]`);

    if (!found) throw new Error(`No part ${String(id)}`);

    return found;
  }

  it("is offered only in a locked part's More menu", async () => {
    open();

    await lockedPart(1);
    await lockedPart(3);

    expect(screen.getAllByRole("button", { name: "More for this locked part" })).toHaveLength(
      2,
    );
    expect(screen.queryByText(/Edit Markdown/)).toBeNull();
  });

  it("opens the part's exact Markdown in a text box, under its warning, with focus in it", async () => {
    open();

    const box = await editMarkdown(1);

    expect(box).toHaveValue("<div>Kept as it is.</div>");
    expect(box).toHaveFocus();
    expect(part(1)).toHaveTextContent(
      "You are editing the Markdown this part is stored as. Turva checks it when you save, but cannot show it formatted until then.",
    );
  });

  it("sends only that part, as Markdown, once ticked, and refuses until then", async () => {
    const editor = open();
    const box = await editMarkdown(1);

    await userEvent.clear(box);
    await userEvent.type(box, "<div>Changed.</div>");
    await userEvent.click(within(part(1)).getByRole("button", { name: "Done" }));

    expect(
      within(part(1)).getByRole("textbox", { name: "The Markdown you wrote" }),
    ).toHaveValue("<div>Changed.</div>");
    // The buttons pressed have gone: on to the tick box, the next thing to do.
    await waitFor(() =>
      expect(
        within(part(1)).getByRole("checkbox", { name: "I have checked this part" }),
      ).toHaveFocus(),
    );
    expect(() => editor.save()).toThrow(UncheckedPartsError);

    await userEvent.click(
      within(part(1)).getByRole("checkbox", { name: "I have checked this part" }),
    );

    expect(editor.changed()).toBe(true);
    expect(editor.save()).toEqual([
      KEPT(0),
      { text: "<div>Changed.</div>", markdown: true },
      KEPT(2),
      KEPT_LOCKED(3),
      KEPT(4),
    ]);
  });

  it("restores the exact text on Cancel, and keeps the part byte for byte", async () => {
    const editor = open();
    const box = await editMarkdown(1);

    await userEvent.type(box, " More.");
    await userEvent.click(within(part(1)).getByRole("button", { name: "Cancel" }));

    await lockedPart(1);
    await waitFor(() =>
      expect(within(part(1)).getByRole("button", { name: "Unlock to edit" })).toHaveFocus(),
    );
    expect(editor.save()).toEqual([KEPT(0), KEPT_LOCKED(1), KEPT(2), KEPT_LOCKED(3), KEPT(4)]);

    expect(await editMarkdown(1)).toHaveValue("<div>Kept as it is.</div>");
  });

  it("puts back the original, and sends the part as kept", async () => {
    const editor = open();
    const box = await editMarkdown(3);

    await userEvent.type(box, " Edited.");
    await userEvent.click(within(part(3)).getByRole("button", { name: "Done" }));
    await userEvent.click(
      within(part(3)).getByRole("button", { name: "Put back the original" }),
    );

    await lockedPart(3);
    expect(editor.save()).toEqual([KEPT(0), KEPT_LOCKED(1), KEPT(2), KEPT_LOCKED(3), KEPT(4)]);
  });

  it("refuses a save while a Markdown text box is still open, and moves to it", async () => {
    const editor = open();
    const box = await editMarkdown(1);

    await userEvent.type(box, " More.");
    act(() => box.blur());

    expect(() => editor.save()).toThrow(
      'Nothing was saved. Choose "Done" or "Cancel" under the Markdown you are editing, then save again.',
    );
    expect(box).toHaveFocus();
  });

  it("offers no More menu once read-only", async () => {
    renderWithMantine(
      <MarkdownEditor
        label="Clinical safety case report"
        blocks={DOCUMENT}
        readOnly
        onDraftChange={() => undefined}
      />,
    );

    await lockedPart(1);

    expect(screen.queryByRole("button", { name: "More for this locked part" })).toBeNull();
  });

  it("leaves a part locked when Done changes nothing but its line endings", async () => {
    const windows = [
      block(0, "The first paragraph."),
      block(1, "<div>\r\nKept as it is.\r\n</div>", { kind: "html", editable: false }),
    ];
    const editor = open(windows);
    const box = await editMarkdown(1);

    // Typing anything hands back the text box's own text, whose line
    // endings are always "\n", even once the typing is taken out again.
    await userEvent.type(box, "x{Backspace}");
    await userEvent.click(within(part(1)).getByRole("button", { name: "Done" }));

    await lockedPart(1);
    expect(editor.save()).toEqual([KEPT(0), KEPT_LOCKED(1)]);
  });

  it("types a new line into the Markdown text box, not into the document", async () => {
    const editor = open();
    const box = await editMarkdown(1);

    await userEvent.type(box, "{Enter}<p>More.</p>");
    await userEvent.click(within(part(1)).getByRole("button", { name: "Done" }));
    await userEvent.click(
      within(part(1)).getByRole("checkbox", { name: "I have checked this part" }),
    );

    expect(editor.save()[1]).toEqual({
      text: "<div>Kept as it is.</div>\n<p>More.</p>",
      markdown: true,
    });
  });

  it("keeps Markdown typed in an open text box, frozen, while editing rights are gone", async () => {
    const view = (readOnly: boolean) => (
      <MarkdownEditor
        label="Clinical safety case report"
        blocks={DOCUMENT}
        readOnly={readOnly}
        onDraftChange={() => undefined}
      />
    );
    const { rerender } = renderWithMantine(view(false));
    const box = await editMarkdown(1);

    await userEvent.type(box, " Typed.");
    rerender(view(true));

    const frozen = within(part(1)).getByRole("textbox", { name: "Markdown for this part" });

    expect(frozen).toHaveValue("<div>Kept as it is.</div> Typed.");
    expect(frozen).toHaveAttribute("readonly");
    expect(within(part(1)).queryByRole("button", { name: "Done" })).toBeNull();

    rerender(view(false));

    expect(
      within(part(1)).getByRole("textbox", { name: "Markdown for this part" }),
    ).toHaveValue("<div>Kept as it is.</div> Typed.");
  });
});

describe("review: pasting over a locked part", () => {
  it("says nothing was pasted, and keeps the part, when a locked part is selected", async () => {
    const views = vi.spyOn(EditorView.prototype, "updateState");

    try {
      open();

      const part = await lockedPart(1);
      const view = views.mock.contexts.at(-1);

      if (!(view instanceof EditorView)) throw new Error("No editor view");

      let at = -1;

      view.state.doc.forEach((node, offset) => {
        if (node.type.name === "protectedBlock" && node.attrs["blockId"] === 1) at = offset;
      });
      act(() => {
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
      });
      fireEvent.paste(view.dom, {
        clipboardData: {
          getData: (type: string) =>
            type === "text/html"
              ? "<p><b>Over</b> it.</p>"
              : type === "text/plain"
                ? "Over it."
                : "",
        },
      });

      expect(screen.getByRole("status")).toHaveTextContent(
        "Nothing was pasted. A locked part cannot be pasted over: put the cursor in the text, then paste again.",
      );
      expect(part).toBeInTheDocument();
      expect(view.dom).not.toHaveTextContent("Over it.");
    } finally {
      views.mockRestore();
    }
  });
});

describe("live check: what counts as a change", () => {
  /** A document ending in a list, as a safety file's overview does, with its contents. */
  const ENDS_IN_A_LIST: OpenedBlock[] = [
    block(0, "## Contents", { kind: "heading" }),
    block(1, "- The plan\n- The report", { kind: "list" }),
  ];

  /** Open a document, and the editor's view, to move the cursor as a click would. */
  async function openWithView(blocks: readonly OpenedBlock[]) {
    const views = vi.spyOn(EditorView.prototype, "updateState");
    const editor = open(blocks);

    await waitFor(() => expect(views.mock.contexts.at(-1)).toBeInstanceOf(EditorView));

    const view = views.mock.contexts.at(-1);

    views.mockRestore();
    if (!(view instanceof EditorView)) throw new Error("No editor view");

    return { editor, view };
  }

  it("is unchanged when the cursor moves in a document ending in a list", async () => {
    const { editor, view } = await openWithView(ENDS_IN_A_LIST);

    // The editor adds an empty line after a closing list for the cursor,
    // which saves as nothing.
    act(() => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)));
    });

    expect(editor.changed()).toBe(false);
    expect(editor.save().map((entry) => ("kept" in entry ? entry.kept : "written"))).toEqual([
      0, 1,
    ]);
  });

  it("is unchanged again once typed text is deleted", async () => {
    const { editor, view } = await openWithView(ENDS_IN_A_LIST);

    act(() => {
      view.dispatch(view.state.tr.insertText("X", 3));
    });
    expect(editor.changed()).toBe(true);

    act(() => {
      view.dispatch(view.state.tr.delete(3, 4));
    });
    expect(editor.changed()).toBe(false);
    expect(editor.save().map((entry) => ("kept" in entry ? entry.kept : "written"))).toEqual([
      0, 1,
    ]);
  });

  it("stays changed once a locked part is deleted, even with the text as it was", async () => {
    const editor = open();

    await userEvent.click(
      within(await lockedPart(1)).getByRole("button", { name: "Delete this part" }),
    );
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Delete this part?" })).getByRole(
        "button",
        { name: "Delete this part" },
      ),
    );

    await waitFor(() => expect(editor.changed()).toBe(true));
  });
});

describe("review: nothing to save once a part is put back", () => {
  it("is unchanged after unlocking a part and putting back the original", async () => {
    const editor = open();

    await unlock(3);
    await userEvent.click(
      within(unlockedPart(3)).getByRole("button", { name: "Put back the original" }),
    );
    await lockedPart(3);

    expect(editor.changed()).toBe(false);
  });

  it("is unchanged after a part's Markdown is edited back to what was stored", async () => {
    const editor = open();

    await userEvent.click(
      within(await lockedPart(1)).getByRole("button", { name: "More for this locked part" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: "Edit Markdown (for people who know Markdown)",
      }),
    );
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Markdown for this part" }),
      "x{Backspace}",
    );
    await userEvent.click(
      within(
        document.querySelector<HTMLElement>('[data-locked-part="1"]') ?? document.body,
      ).getByRole("button", { name: "Done" }),
    );

    expect(editor.changed()).toBe(false);
  });

  it("is changed while a part's edited Markdown waits to be saved", async () => {
    const editor = open();

    await userEvent.click(
      within(await lockedPart(1)).getByRole("button", { name: "More for this locked part" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: "Edit Markdown (for people who know Markdown)",
      }),
    );
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Markdown for this part" }),
      " Edited.",
    );
    await userEvent.click(
      within(
        document.querySelector<HTMLElement>('[data-locked-part="1"]') ?? document.body,
      ).getByRole("button", { name: "Done" }),
    );

    expect(editor.changed()).toBe(true);
  });
});
