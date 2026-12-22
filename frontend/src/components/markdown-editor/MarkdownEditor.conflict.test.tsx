/**
 * The document editor after a save met a newer version: the newer version
 * opens whole, the person's own changes are carried over for them to
 * decide one by one, and other people's changes are labelled with who made
 * them. A save is refused until every carried-over change is decided, and
 * each decision sends exactly the save it says.
 */

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Fragment, Slice } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { EditorView } from "@tiptap/pm/view";
import { describe, expect, it, vi } from "vitest";

import type { SafetyDocumentChanges, SavedChange } from "@/api/types";
import { renderWithMantine } from "@/test/test-utils";
import type { OpenedBlock, SaveEntry } from "./blocks";
import { compareVersions } from "./conflict";
import { UndecidedChangesError } from "./conflictEditing";
import MarkdownEditor, { type DocumentDraft } from "./MarkdownEditor";
import { structureOf } from "./structure";

/** A version's blocks, numbered by position, each hashed by its text. */
function version(texts: readonly string[], locked: readonly number[] = []): OpenedBlock[] {
  return texts.map((text, id) => ({
    id,
    kind: locked.includes(id) ? "html" : "paragraph",
    text,
    sha256: `hash of ${text}`,
    structure: structureOf(text),
    editable: !locked.includes(id),
  }));
}

function keep(block: OpenedBlock | undefined): SaveEntry {
  if (!block) throw new Error("No such block");

  return { kept: block.id, hash: block.sha256 };
}

function write(text: string): SaveEntry {
  return { text, structure: structureOf(text) };
}

const OKAFOR: SavedChange = {
  short_sha: "a1b2c3d4",
  subject: "docs: fictional change",
  author_name: "Joseph Okafor",
  author_email: "j.okafor@riverbank.example.nhs.uk",
  committed_at: "2026-12-07T14:20:00Z",
  by_you: false,
};
const PATEL: SavedChange = { ...OKAFOR, author_name: "Dr Anita Patel", short_sha: "e5f6a7b8" };

const OPENED = version(
  [
    "Fictional overview.",
    "First part.",
    "Second part.",
    "<div>Kept as it is.</div>",
    "Third part.",
  ],
  [3],
);

/**
 * Patel added a part at the top, and Okafor changed the last part. Each is
 * apart from the person's change: changes that touch are one clash, as in
 * diff3, and clashes have their own tests below.
 */
const LATEST = version(
  [
    "A part Patel added.",
    "Fictional overview.",
    "First part.",
    "Second part.",
    "<div>Kept as it is.</div>",
    "Third part, by Okafor.",
  ],
  [4],
);

const CHANGES: SafetyDocumentChanges = {
  commits: [OKAFOR, PATEL],
  blocks: [1, null, null, null, null, 0],
  deleted: [{ id: 4, commit: 0 }],
  unavailable: null,
};

/** The person changed the first part. */
const SENT = [keep(OPENED[0]), write("First part, mine."), ...OPENED.slice(2).map(keep)];

/** Open the newer version with the draft carried over, and keep the latest draft handed back. */
function open({
  opened = OPENED,
  sent = SENT,
  latest = LATEST,
  changes = CHANGES,
}: {
  opened?: OpenedBlock[];
  sent?: SaveEntry[];
  latest?: OpenedBlock[];
  changes?: SafetyDocumentChanges | null;
} = {}) {
  const handed: { draft: DocumentDraft | null } = { draft: null };

  renderWithMantine(
    <MarkdownEditor
      label="Clinical safety case report"
      blocks={latest}
      conflict={{
        stretches: compareVersions(opened, sent, latest, changes?.blocks ?? null),
        changes,
      }}
      onDraftChange={(draft) => {
        handed.draft = draft;
      }}
    />,
  );

  return {
    draft(): DocumentDraft {
      if (!handed.draft) throw new Error("The editor has not handed back a draft");

      return handed.draft;
    },
    save(): SaveEntry[] {
      return this.draft().prepareSave();
    },
  };
}

/** A carried-over change, once its view has drawn. */
async function carried(id: number): Promise<HTMLElement> {
  return waitFor(() => {
    const part = document.querySelector<HTMLElement>(`[data-carried-change="${String(id)}"]`);

    if (!part || within(part).queryAllByRole("radio").length === 0) {
      throw new Error(`No carried-over change ${String(id)}`);
    }

    return part;
  });
}

function keptIds(entries: readonly SaveEntry[]): (number | string)[] {
  return entries.map((entry) => ("kept" in entry ? entry.kept : entry.text));
}

describe("MarkdownEditor after a conflict", () => {
  it("draws the whole newer version, with the person's change carried over", async () => {
    open();

    const editor = await screen.findByRole("textbox", { name: "Clinical safety case report" });

    await carried(0);
    expect(within(editor).getByText("Fictional overview.")).toBeInTheDocument();
    expect(within(editor).getByText("First part, mine.")).toBeInTheDocument();
    expect(within(editor).getByText("Third part, by Okafor.")).toBeInTheDocument();
    expect(within(editor).getByText("A part Patel added.")).toBeInTheDocument();
  });

  it("labels each change with whose it is, and who last changed the others' parts", async () => {
    open();

    const change = await carried(0);

    expect(within(change).getByRole("radiogroup")).toHaveAccessibleDescription(
      /check your change still fits the document around it\.$/,
    );
    expect(
      screen.getByRole("group", { name: /^Changed by Joseph Okafor, / }),
    ).toHaveTextContent("Third part, by Okafor.");
    expect(
      screen.getByRole("group", { name: /^Changed by Dr Anita Patel, / }),
    ).toHaveTextContent("A part Patel added.");
  });

  it("says plainly when Turva cannot say who changed a part", async () => {
    open({
      changes: { ...CHANGES, blocks: null, deleted: null, unavailable: "Too many saves." },
    });

    await carried(0);
    const unnamed = screen.getAllByRole("group", { name: "Changed since you opened it" });

    expect(unnamed.map((group) => group.textContent)).toEqual([
      expect.stringContaining("A part Patel added.") as unknown,
      expect.stringContaining("Third part, by Okafor.") as unknown,
    ]);
  });

  it("names who saved, and how many parts still need a decision", async () => {
    const editor = open();

    await carried(0);
    expect(
      screen.getByText(
        "Joseph Okafor and Dr Anita Patel saved newer versions while you were editing.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 part still needs your decision.");
    expect(editor.draft().undecided).toBe(1);
    expect(editor.draft().changed).toBe(true);
  });

  it("is still a conflict when Turva could not say who saved", async () => {
    // A failed request for changed_since must not turn the conflict into an
    // ordinary edit, with no summary and Save held as if nothing changed.
    const editor = open({ changes: null });

    await carried(0);
    expect(
      screen.getByText("Somebody saved a newer version while you were editing."),
    ).toBeInTheDocument();
    expect(editor.draft().changed).toBe(true);
  });

  it("decides with the keyboard, choosing with Space", async () => {
    const user = userEvent.setup();
    const editor = open({
      sent: [
        keep(OPENED[0]),
        write("First part, mine."),
        keep(OPENED[2]),
        write("A new part of mine."),
        keep(OPENED[3]),
        keep(OPENED[4]),
      ],
    });

    within(await carried(0))
      .getByRole("radio", { name: "Keep your change" })
      .focus();
    await user.keyboard(" ");
    within(await carried(1))
      .getByRole("radio", { name: "Undo your change" })
      .focus();
    await user.keyboard(" ");

    expect(editor.draft().undecided).toBe(0);
    expect(keptIds(editor.save())).toEqual([0, 1, "First part, mine.", 3, 4, 5]);
  });

  it("keeps a carried-over change when a selection across it is deleted", async () => {
    const views = vi.spyOn(EditorView.prototype, "updateState");

    open();
    await carried(0);

    const view = latestView(views);
    const { doc } = view.state;
    const offsets: number[] = [];

    doc.forEach((_, offset) => offsets.push(offset));

    // From inside the part before the change to inside the part after it:
    // only the change itself is a guarded part in between.
    const before = offsets[1] ?? 0;
    const after = offsets[3] ?? 0;

    expect(doc.child(2).type.name).toBe("carriedChange");
    view.dispatch(
      view.state.tr
        .setSelection(TextSelection.create(doc, before + 2, after + 2))
        .deleteSelection(),
    );

    expect(document.querySelector('[data-carried-change="0"]')).not.toBeNull();
    expect(view.state.doc.eq(doc)).toBe(true);
    views.mockRestore();
  });

  it("refuses a save while a change is undecided, leaving the focus for the page's message", async () => {
    const editor = open();
    const change = await carried(0);

    expect(() => editor.save()).toThrow(UndecidedChangesError);
    expect(() => editor.save()).toThrow("1 part still needs your decision.");
    expect(within(change).getByRole("radio", { name: "Keep your change" })).not.toHaveFocus();
  });

  it("says on an undecided change that a choice is needed once a save is tried, until one is made", async () => {
    const user = userEvent.setup();
    const editor = open();
    const change = await carried(0);

    expect(within(change).queryByText("Choose which to keep.")).toBeNull();

    expect(() => editor.save()).toThrow(UndecidedChangesError);

    await waitFor(() =>
      expect(within(change).getByText("Choose which to keep.")).toBeInTheDocument(),
    );

    await user.click(within(change).getByRole("radio", { name: "Keep your change" }));

    await waitFor(() => expect(within(change).queryByText("Choose which to keep.")).toBeNull());
  });

  it("keeps the change exactly as it was sent, and every other part by the newer version's id", async () => {
    const user = userEvent.setup();
    const editor = open();
    const change = await carried(0);

    await user.click(within(change).getByRole("radio", { name: "Keep your change" }));

    const entries = editor.save();

    expect(keptIds(entries)).toEqual([0, 1, "First part, mine.", 3, 4, 5]);
    expect(entries[2]).toBe(SENT[1]);
    expect(entries[5]).toEqual({
      kept: 5,
      hash: "hash of Third part, by Okafor.",
      structure: expect.anything() as unknown,
    });
    expect(within(change).getByRole("radio", { name: "Keep your change" })).toBeChecked();
    expect(within(change).getByRole("radio", { name: "Keep your change" })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Nothing of yours needs a decision.");
  });

  it("drops the change, keeping the newer version's part", async () => {
    const user = userEvent.setup();
    const editor = open();
    const change = await carried(0);

    await user.click(within(change).getByRole("radio", { name: "Undo your change" }));

    expect(keptIds(editor.save())).toEqual([0, 1, 2, 3, 4, 5]);
    expect(within(change).getByRole("radio", { name: "Undo your change" })).toBeChecked();
  });

  it("opens the change to edit under the choices, with the text it replaces above", async () => {
    const user = userEvent.setup();
    const editor = open();
    const change = await carried(0);

    await user.click(within(change).getByRole("radio", { name: "Edit your change" }));

    const editing = await carried(0);

    expect(within(editing).getAllByTestId("quoted-text")[1]).toHaveTextContent("First part.");
    expect(within(editing).getByRole("group", { name: "Edit your change" })).toHaveTextContent(
      "First part, mine.",
    );
    expect(keptIds(editor.save())).toEqual([0, 1, "First part, mine.", 3, 4, 5]);
  });

  it("changes a decision by choosing another option, and drops the edits", async () => {
    const user = userEvent.setup();
    const editor = open();

    await user.click(within(await carried(0)).getByRole("radio", { name: "Edit your change" }));
    await user.click(within(await carried(0)).getByRole("radio", { name: "Undo your change" }));

    const change = await carried(0);

    await waitFor(() =>
      expect(within(change).getByRole("radio", { name: "Undo your change" })).toHaveFocus(),
    );
    expect(within(change).queryByRole("group", { name: "Edit your change" })).toBeNull();
    expect(keptIds(editor.save())).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("counts the changes still to decide on each refused save", async () => {
    const user = userEvent.setup();
    // Two changes: the first part, and a new part before the locked one.
    const editor = open({
      sent: [
        keep(OPENED[0]),
        write("First part, mine."),
        keep(OPENED[2]),
        write("A new part of mine."),
        keep(OPENED[3]),
        keep(OPENED[4]),
      ],
    });
    const first = await carried(0);
    const second = await carried(1);

    expect(screen.queryByRole("button", { name: "Next decision" })).toBeNull();
    expect(() => editor.save()).toThrow("2 parts still need your decision.");
    await waitFor(() =>
      expect(within(second).getByText("Choose which to keep.")).toBeInTheDocument(),
    );

    await user.click(within(first).getByRole("radio", { name: "Keep your change" }));

    expect(() => editor.save()).toThrow("1 part still needs your decision.");
    expect(within(second).getByRole("radio", { name: "Keep your change" })).not.toHaveFocus();
  });

  it("carries over a deletion, kept or dropped, with no Edit", async () => {
    const user = userEvent.setup();
    const sent = [keep(OPENED[0]), keep(OPENED[1]), keep(OPENED[3]), keep(OPENED[4])];
    const editor = open({ sent });
    const change = await carried(0);

    expect(within(change).getByRole("radiogroup")).toHaveAccessibleDescription(
      /check your deletion still fits/,
    );
    expect(within(change).queryByRole("radio", { name: "Edit your change" })).toBeNull();

    await user.click(within(change).getByRole("radio", { name: "Keep your deletion" }));
    expect(keptIds(editor.save())).toEqual([0, 1, 2, 4, 5]);
  });

  it("labels a part somebody else deleted", async () => {
    // Okafor deleted the first part; the person changed the last.
    const latest = version(
      ["Fictional overview.", "Second part.", "<div>Kept as it is.</div>", "Third part."],
      [2],
    );

    open({
      sent: [...OPENED.slice(0, 4).map(keep), write("Third part, mine.")],
      latest,
      changes: {
        ...CHANGES,
        blocks: [null, null, null, null],
        deleted: [{ id: 1, commit: 0 }],
      },
    });

    await carried(0);
    const deletion = screen.getByRole("group", { name: /^Deleted by Joseph Okafor, / });

    // What went, from the version the person opened, so they can see it.
    expect(within(deletion).getByTestId("deleted-text")).toHaveTextContent("First part.");
    expect(deletion).not.toHaveTextContent("no longer in the document");
  });
});

/** Okafor changed the first part, which the person changed too. */
const CLASHED = version(
  [
    "Fictional overview.",
    "First part, by Okafor.",
    "Second part.",
    "<div>Kept as it is.</div>",
    "Third part.",
  ],
  [3],
);

const CLASH_CHANGES: SafetyDocumentChanges = {
  commits: [OKAFOR],
  blocks: [null, 0, null, null, null],
  deleted: [{ id: 1, commit: 0 }],
  unavailable: null,
};

/**
 * The document editor's view while a change is edited: the latest one
 * holding the part being edited, since each version a clash shows is
 * drawn by a reader with a view of its own.
 */
function editingView(views: { mock: { contexts: unknown[] } }): EditorView {
  const view = [...views.mock.contexts].reverse().find((each): each is EditorView => {
    if (!(each instanceof EditorView)) return false;

    let editing = false;

    each.state.doc.forEach((node) => {
      if (node.type.name === "carriedEdit") editing = true;
    });

    return editing;
  });

  if (!view) throw new Error("No editor view holding an edited change");

  return view;
}

/**
 * The document editor's view, the latest one on the page. A card proves
 * each part it draws in an editor nobody sees, whose view is never on the
 * page.
 */
function latestView(views: { mock: { contexts: unknown[] } }): EditorView {
  const view = [...views.mock.contexts]
    .reverse()
    .find((each): each is EditorView => each instanceof EditorView && each.dom.isConnected);

  if (!view) throw new Error("No editor view");

  return view;
}

describe("MarkdownEditor with a clash", () => {
  it("asks which to keep, showing each version whole, with no buttons", async () => {
    open({ latest: CLASHED, changes: CLASH_CHANGES });

    const clash = await carried(0);

    expect(
      within(clash).getByRole("radiogroup", { name: "Choose which to keep" }),
    ).toHaveAccessibleDescription(
      /^You changed this part, and Joseph Okafor saved a change to it on .*, after you opened it\.$/,
    );
    expect(within(clash).getByRole("radio", { name: "Keep your version" })).not.toBeChecked();
    expect(within(clash).getByText("First part, mine.")).toBeInTheDocument();
    expect(within(clash).getByText("First part, by Okafor.")).toBeInTheDocument();
    expect(clash.querySelector("del, ins")).toBeNull();
    expect(within(clash).queryByRole("button")).toBeNull();
  });

  it("refuses a save while the clash is open", async () => {
    const editor = open({ latest: CLASHED, changes: CLASH_CHANGES });

    await carried(0);
    expect(editor.draft().undecided).toBe(1);
    expect(() => editor.save()).toThrow(UndecidedChangesError);
  });

  it("keeps the newer version, keeping every part by its id", async () => {
    const user = userEvent.setup();
    const editor = open({ latest: CLASHED, changes: CLASH_CHANGES });

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Keep Joseph Okafor's version" }),
    );

    expect(
      within(await carried(0)).getByRole("radio", { name: "Keep Joseph Okafor's version" }),
    ).toBeChecked();
    expect(keptIds(editor.save())).toEqual([0, 1, 2, 3, 4]);
  });

  it("keeps the person's version, exactly as they sent it", async () => {
    const user = userEvent.setup();
    const editor = open({ latest: CLASHED, changes: CLASH_CHANGES });

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Keep your version" }),
    );

    expect(editor.save()[1]).toEqual(write("First part, mine."));
    expect(keptIds(editor.save())).toEqual([0, "First part, mine.", 2, 3, 4]);
  });

  it("opens the person's own version to edit, under the choices", async () => {
    const user = userEvent.setup();
    const views = vi.spyOn(EditorView.prototype, "updateState");
    const editor = open({ latest: CLASHED, changes: CLASH_CHANGES });

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Edit your version" }),
    );

    const editing = await carried(0);

    expect(within(editing).getByRole("radio", { name: "Edit your version" })).toBeChecked();
    expect(
      within(editing).getByRole("group", { name: "Edit your version" }),
    ).toBeInTheDocument();
    // Left as it is, the person's version is saved.
    expect(keptIds(editor.save())).toEqual([0, "First part, mine.", 2, 3, 4]);

    const view = editingView(views);
    let end = -1;

    view.state.doc.descendants((node, position) => {
      if (node.type.name === "paragraph" && node.textContent === "First part, mine.") {
        end = position + node.nodeSize - 1;
      }
    });
    view.dispatch(view.state.tr.insertText(" Agreed.", end));

    expect(keptIds(editor.save())).toEqual([0, "First part, mine. Agreed.", 2, 3, 4]);
    views.mockRestore();
  });

  it("changes a decision by choosing another option, and drops the edits", async () => {
    const user = userEvent.setup();
    const views = vi.spyOn(EditorView.prototype, "updateState");
    const editor = open({ latest: CLASHED, changes: CLASH_CHANGES });

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Edit your version" }),
    );

    const view = editingView(views);
    let end = -1;

    view.state.doc.descendants((node, position) => {
      if (node.type.name === "paragraph" && node.textContent === "First part, mine.") {
        end = position + node.nodeSize - 1;
      }
    });
    view.dispatch(view.state.tr.insertText(" Agreed.", end));

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Keep Joseph Okafor's version" }),
    );

    const clash = await carried(0);

    expect(within(clash).queryByRole("group", { name: "Edit your version" })).toBeNull();
    await waitFor(() =>
      expect(
        within(clash).getByRole("radio", { name: "Keep Joseph Okafor's version" }),
      ).toHaveFocus(),
    );
    expect(keptIds(editor.save())).toEqual([0, 1, 2, 3, 4]);

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Keep your version" }),
    );
    expect(keptIds(editor.save())).toEqual([0, "First part, mine.", 2, 3, 4]);
    views.mockRestore();
  });

  it("decides a clash in a locked part, shown as the reader shows it", async () => {
    const user = userEvent.setup();
    const mine: SaveEntry = { text: "<div>Mine.</div>", markdown: true };
    const sent = [keep(OPENED[0]), keep(OPENED[1]), keep(OPENED[2]), mine, keep(OPENED[4])];
    const latest = version(
      [
        "Fictional overview.",
        "First part.",
        "Second part.",
        "<div>Theirs.</div>",
        "Third part.",
      ],
      [3],
    );
    const changes = { ...CLASH_CHANGES, blocks: [null, null, null, 0, null], deleted: null };
    const editor = open({ sent, latest, changes });

    const clash = await carried(0);
    const boxes = within(clash).getAllByTestId("quoted-text");

    expect(boxes[0]).toHaveTextContent("Mine.");
    expect(boxes[1]).toHaveTextContent("Theirs.");
    // The person's version holds a locked part the newer one does not,
    // which cannot be opened to edit.
    expect(within(clash).queryByRole("radio", { name: "Edit your version" })).toBeNull();

    await user.click(within(clash).getByRole("radio", { name: "Keep your version" }));
    expect(editor.save()[3]).toEqual(mine);

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Keep Joseph Okafor's version" }),
    );
    expect(keptIds(editor.save())).toEqual([0, 1, 2, 3, 4]);
  });

  it("opens a locked part the person's version kept as a locked part, still kept by its id", async () => {
    const user = userEvent.setup();
    const sent = [
      keep(OPENED[0]),
      write("First part, mine."),
      keep(OPENED[2]),
      keep(OPENED[3]),
      keep(OPENED[4]),
    ];
    const latest = version(
      [
        "Fictional overview.",
        "First part, by Okafor.",
        "Second part.",
        "<div>Kept as it is.</div>",
        "Third part.",
      ],
      [3],
    );
    const changes = { ...CLASH_CHANGES, blocks: [null, 0, null, null, null], deleted: null };
    const editor = open({ sent, latest, changes });

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Edit your version" }),
    );

    expect(keptIds(editor.save())).toEqual([0, "First part, mine.", 2, 3, 4]);
  });

  it("decides a part the person deleted and somebody else changed", async () => {
    const user = userEvent.setup();
    const sent = [keep(OPENED[0]), keep(OPENED[2]), keep(OPENED[3]), keep(OPENED[4])];
    const editor = open({ sent, latest: CLASHED, changes: CLASH_CHANGES });

    const clash = await carried(0);

    // The person's side shows what they deleted, struck through.
    const [mine] = within(clash).getAllByTestId("quoted-text");
    expect(mine).toContainElement(within(clash).getByTestId("deleted-text"));
    expect(within(clash).getByTestId("deleted-text")).toHaveTextContent(/^First part\.$/);

    await user.click(within(clash).getByRole("radio", { name: "Keep your version" }));
    expect(keptIds(editor.save())).toEqual([0, 2, 3, 4]);
  });

  it("decides a part somebody else deleted and the person changed", async () => {
    const user = userEvent.setup();
    const latest = version(
      ["Fictional overview.", "Second part.", "<div>Kept as it is.</div>", "Third part."],
      [2],
    );
    const changes = { ...CLASH_CHANGES, blocks: [null, null, null, null] };
    const editor = open({ latest, changes });

    const clash = await carried(0);

    expect(within(clash).getByRole("radiogroup")).toHaveAccessibleDescription(
      /Joseph Okafor deleted it on /,
    );
    // Their side shows what they deleted, as the person opened it, struck through.
    const [, theirs] = within(clash).getAllByTestId("quoted-text");
    expect(theirs).toContainElement(within(clash).getByTestId("deleted-text"));
    expect(within(clash).getByTestId("deleted-text")).toHaveTextContent(/^First part\.$/);

    await user.click(within(clash).getByRole("radio", { name: "Keep your version" }));
    expect(keptIds(editor.save())).toEqual([0, "First part, mine.", 1, 2, 3]);

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Keep Joseph Okafor's version" }),
    );
    expect(keptIds(editor.save())).toEqual([0, 1, 2, 3]);
  });

  it("edits a part somebody else deleted from the person's version", async () => {
    const user = userEvent.setup();
    const latest = version(
      ["Fictional overview.", "Second part.", "<div>Kept as it is.</div>", "Third part."],
      [2],
    );
    const editor = open({
      latest,
      changes: { ...CLASH_CHANGES, blocks: [null, null, null, null] },
    });

    await user.click(
      within(await carried(0)).getByRole("radio", { name: "Edit your version" }),
    );

    expect(keptIds(editor.save())).toEqual([0, "First part, mine.", 1, 2, 3]);
  });

  it("cannot be deleted, typed over or pasted over", async () => {
    const views = vi.spyOn(EditorView.prototype, "updateState");

    open({ latest: CLASHED, changes: CLASH_CHANGES });
    await carried(0);

    const view = latestView(views);
    const { doc } = view.state;
    const at = doc.child(0).nodeSize;

    expect(doc.child(1).type.name).toBe("carriedChange");

    const selected = () => view.state.tr.setSelection(NodeSelection.create(doc, at));
    const paragraph = view.state.schema.nodes["paragraph"]?.create(
      null,
      view.state.schema.text("Pasted."),
    );

    if (!paragraph) throw new Error("No paragraph");

    view.dispatch(selected().deleteSelection());
    view.dispatch(selected().insertText("x"));
    view.dispatch(selected().replaceSelection(new Slice(Fragment.from(paragraph), 0, 0)));

    expect(view.state.doc.eq(doc)).toBe(true);
    expect(document.querySelector('[data-carried-change="0"]')).not.toBeNull();
    views.mockRestore();
  });

  it("refuses a save while clashes and carried-over changes are still to decide", async () => {
    const user = userEvent.setup();
    const editor = open({
      latest: CLASHED,
      changes: CLASH_CHANGES,
      sent: [
        keep(OPENED[0]),
        write("First part, mine."),
        keep(OPENED[2]),
        write("A new part of mine."),
        keep(OPENED[3]),
        keep(OPENED[4]),
      ],
    });
    const clash = await carried(0);
    const change = await carried(1);

    expect(() => editor.save()).toThrow("2 parts still need your decision.");
    expect(within(clash).getByRole("radio", { name: "Keep your version" })).not.toHaveFocus();

    await user.click(within(clash).getByRole("radio", { name: "Keep your version" }));

    expect(() => editor.save()).toThrow("1 part still needs your decision.");
    expect(within(change).getByRole("radio", { name: "Keep your change" })).not.toHaveFocus();
  });
});
