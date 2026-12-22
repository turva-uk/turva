/**
 * SafetyDocumentEditor: what a save sends, and that the draft survives
 * every way a save can fail. The draft is changed by deleting a locked
 * part, which jsdom can do exactly, where typing into the editor's
 * formatted text needs a browser; the stories type for real.
 */

import { act, screen, waitFor, within } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Link, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/api/client";
import {
  DocumentIntegrityError,
  type SaveEntry,
  UncheckedPartsError,
} from "@/components/markdown-editor/blocks";
import { UNCHECKED_ERROR } from "@/components/markdown-editor/lockedParts";
import { UndecidedChangesError } from "@/components/markdown-editor/conflictEditing";
import {
  SAMPLE_DOCUMENT_BLOCKS,
  SAMPLE_HTML_PART,
  SAMPLE_PLAIN_PART,
} from "@/components/markdown-editor/sampleDocument";
import { unlockPart } from "@/test/narrativeParts";
import { renderWithMantine } from "@/test/test-utils";

import {
  BEHIND,
  CONFLICT,
  NEWER_BESIDE_SAVE,
  outcomeOf,
  partsNeedingAttention,
  refusalOf,
} from "./documentSaveOutcome";
import SafetyDocumentEditor, { NOTHING_TO_SAVE } from "./SafetyDocumentEditor";

const HEAD = "a".repeat(40);
const TITLE = "Clinical safety case report";

type Save = (entries: SaveEntry[], expectedHead: string) => Promise<void>;

function editor(
  onSave: Save = vi.fn<Save>().mockResolvedValue(undefined),
  onCancel = vi.fn(),
  timeoutMs?: number,
  onSaved = vi.fn(),
) {
  const view = renderWithMantine(
    <SafetyDocumentEditor
      timeoutMs={timeoutMs}
      title={TITLE}
      blocks={SAMPLE_DOCUMENT_BLOCKS}
      headSha={HEAD}
      latestHref="/safety-files/riverbank/documents/safety-case-report"
      onSave={onSave}
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );

  return { onSave, onSaved, onCancel, unmount: view.unmount };
}

/** A save that answers only when the test says, as a slow network would. */
function heldSave(): { onSave: Save; answer: () => void } {
  let answer = () => {};
  const onSave = vi.fn<Save>(
    () =>
      new Promise<void>((resolve) => {
        answer = resolve;
      }),
  );

  return { onSave, answer: () => answer() };
}

/** Type a line at the top of the document, as a person would. */
function typeALine(text: string): void {
  act(() => {
    theEditor().commands.insertContentAt(0, {
      type: "paragraph",
      content: [{ type: "text", text }],
    });
  });
}

/**
 * A draft that is not signed off never leaves the editor: no button copies
 * or downloads it, whatever went wrong.
 */
function expectNoWayToExportTheDraft() {
  expect(screen.queryByRole("button", { name: /copy/i })).toBeNull();
  expect(screen.queryByRole("button", { name: /download/i })).toBeNull();
}

/** The locked part, once its note has been drawn. */
async function lockedPart(id: number): Promise<HTMLElement> {
  return waitFor(() => {
    const part = document.querySelector<HTMLElement>(`[data-locked-part="${String(id)}"]`);

    if (!part) throw new Error(`No locked part ${String(id)}`);

    return part;
  });
}

/** The document editor on the page, as Tiptap marks its element. */
function theEditor(): Editor {
  const dom = document.querySelector(".ProseMirror");

  if (dom === null || !("editor" in dom) || !(dom.editor instanceof Editor)) {
    throw new Error("No document editor on the page");
  }

  return dom.editor;
}

/** Change the draft: delete the locked HTML part, confirming it. */
async function deleteThePart(): Promise<void> {
  await userEvent.click(
    within(await lockedPart(SAMPLE_HTML_PART)).getByRole("button", {
      name: "Delete this part",
    }),
  );
  await userEvent.click(
    within(await screen.findByRole("dialog", { name: "Delete this part?" })).getByRole(
      "button",
      {
        name: "Delete this part",
      },
    ),
  );
  await waitFor(() =>
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull(),
  );
}

function saveButton(): HTMLElement {
  return screen.getByRole("button", { name: "Save" });
}

async function save(): Promise<void> {
  await userEvent.click(saveButton());
}

/** A save that fails with the given status, as the API client throws it. */
function failing(status: number, message: string): Save {
  return vi.fn<Save>().mockRejectedValue(new ApiError(status, message));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the editor's name", () => {
  it("is not shown above the editor, since the page's title names the document", async () => {
    editor();
    await lockedPart(SAMPLE_HTML_PART);

    expect(screen.queryByText(TITLE)).toBeNull();
    expect(screen.getByRole("textbox", { name: TITLE })).toBeInTheDocument();
  });
});

describe("saving", () => {
  it("lets Save be pressed before anything is typed, sending nothing and saying why", async () => {
    const { onSave } = editor();
    await lockedPart(SAMPLE_HTML_PART);

    expect(saveButton()).not.toHaveAttribute("aria-disabled");
    await save();

    expect(onSave).not.toHaveBeenCalled();
    const nothing = (await screen.findByText(NOTHING_TO_SAVE.title)).closest<HTMLElement>(
      '[role="alert"]',
    );
    if (!nothing) throw new Error("The message is not an alert");
    expect(nothing).toHaveTextContent(NOTHING_TO_SAVE.description);
    expect(nothing).toHaveFocus();
    // The first of the editor's messages, so directly below the page's title.
    expect(nothing.parentElement?.firstElementChild).toBe(nothing);

    // A second press, with the message still showing, moves focus back to it.
    saveButton().focus();
    await save();
    await waitFor(() =>
      expect(screen.getByText(NOTHING_TO_SAVE.title).closest('[role="alert"]')).toHaveFocus(),
    );
    expect(onSave).not.toHaveBeenCalled();

    // A change makes it untrue, so it goes, and Save then sends.
    await deleteThePart();
    expect(screen.queryByText(NOTHING_TO_SAVE.title)).toBeNull();
    await save();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  });

  it("sends kept ids for the untouched parts, against the version that was opened", async () => {
    const { onSave } = editor();

    await deleteThePart();
    await save();

    expect(onSave).toHaveBeenCalledOnce();

    const [entries, head] = vi.mocked(onSave).mock.calls[0] ?? [];

    expect(head).toBe(HEAD);
    expect(entries?.map((entry) => ("kept" in entry ? entry.kept : "written"))).toEqual([
      0, 1, 2, 4,
    ]);
    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
  });

  it("sends once, however many times Save is pressed while it is sending", async () => {
    let finish: () => void = () => undefined;
    const onSave = vi.fn<Save>(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );

    editor(onSave);
    await deleteThePart();
    await save();
    await save();

    expect(onSave).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    await act(async () => {
      finish();
      await Promise.resolve();
    });
  });

  it("shows the alert and sends nothing when the browser refuses the save", async () => {
    const { onSave } = editor();

    await deleteThePart();
    // A line typed with spaces in front: the browser refuses it, since the
    // file's readers would show it differently.
    act(() => {
      theEditor().commands.insertContentAt(0, {
        type: "paragraph",
        content: [{ type: "text", text: "  Indented by hand." }],
      });
    });
    await save();

    expect(onSave).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "\u201cIndented by hand.\u201d starts with spaces or a tab",
    );
  });

  it("says first, at the top, how many parts need attention, and moves focus there on every press", async () => {
    const { onSave } = editor();

    await unlockPart(SAMPLE_PLAIN_PART);
    const box = await screen.findByRole("checkbox", { name: "I have checked this part" });
    await save();

    expect(onSave).not.toHaveBeenCalled();
    const problems = (
      await screen.findByText("Please check the highlighted parts")
    ).closest<HTMLElement>('[role="alert"]');
    if (!problems) throw new Error("The count is not an alert");
    expect(problems).toHaveTextContent("1 part needs attention.");
    expect(problems).toHaveFocus();
    // The first of the editor's messages, so directly below the page's title.
    expect(problems.parentElement?.firstElementChild).toBe(problems);
    expect(box).toHaveAccessibleDescription(new RegExp(UNCHECKED_ERROR));
    expect(box).not.toHaveFocus();

    // A second press, with the message still showing, moves focus back to it.
    await save();
    await waitFor(() =>
      expect(
        screen.getByText("Please check the highlighted parts").closest('[role="alert"]'),
      ).toHaveFocus(),
    );

    // Once the part is ticked, the save goes and the message with it.
    await userEvent.click(box);
    await save();
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(screen.queryByText("Please check the highlighted parts")).toBeNull();
  });

  it("drops the count when the next press is refused for another reason", async () => {
    editor();

    await unlockPart(SAMPLE_PLAIN_PART);
    await screen.findByRole("checkbox", { name: "I have checked this part" });
    await save();
    await screen.findByText("Please check the highlighted parts");

    await userEvent.click(screen.getByRole("checkbox", { name: "I have checked this part" }));
    typeALine("  Indented by hand.");
    await save();

    expect(await screen.findByRole("alert")).toHaveTextContent("starts with spaces or a tab");
    expect(screen.queryByText("Please check the highlighted parts")).toBeNull();
  });
});

describe("news from the page about the version being edited", () => {
  function withNews(onSave: Save = vi.fn<Save>().mockResolvedValue(undefined)) {
    renderWithMantine(
      <SafetyDocumentEditor
        title={TITLE}
        blocks={SAMPLE_DOCUMENT_BLOCKS}
        headSha={HEAD}
        latestHref="/safety-files/riverbank/documents/safety-case-report"
        onSave={onSave}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
        notice={<p>A fictional notice from the page.</p>}
        newerVersionSaved
      />,
    );
  }

  it("shows the page's notice, and says beside Save that a newer version was saved", async () => {
    withNews();

    expect(await screen.findByText("A fictional notice from the page.")).toBeVisible();
    expect(screen.getByText(NEWER_BESIDE_SAVE)).toBeVisible();
    // Announced as it appears, without moving focus.
    expect(screen.getByRole("status")).toHaveTextContent(NEWER_BESIDE_SAVE);
  });

  it("keeps a failed save's message above the notice, and drops the line once Save is held", async () => {
    withNews(failing(409, "This safety file changed after you opened it."));
    await deleteThePart();
    await save();

    const alert = await screen.findByRole("alert");
    const notice = screen.getByText("A fictional notice from the page.");

    expect(
      alert.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText(NEWER_BESIDE_SAVE)).toBeNull();
  });
});

describe("a failed save keeps the draft", () => {
  it("after a conflict: says so, never reloads the blocks, and freezes the draft", async () => {
    editor(failing(409, "This safety file changed after you opened it."));
    await deleteThePart();
    await save();

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent(CONFLICT);
    expect(
      within(alert).getByRole("link", { name: /Open the latest version/ }),
    ).toHaveAttribute("target", "_blank");
    // The deleted part stays deleted: the newer text never replaces the draft.
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull();
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("textbox", { name: TITLE })).toHaveAttribute(
      "contenteditable",
      "false",
    );
    expect(alert).toHaveTextContent("Open the latest version to see what changed.");
    expectNoWayToExportTheDraft();
  });

  it("after editing rights go: turns the editor read-only, and keeps the draft on screen", async () => {
    editor(failing(403, "You no longer have editing rights for this safety file."));
    await deleteThePart();
    await save();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You no longer have editing rights for this safety file. Nothing was saved. Your changes stay on screen until you leave this page.",
    );
    expect(screen.getByRole("textbox", { name: TITLE })).toHaveAttribute(
      "contenteditable",
      "false",
    );
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull();
    expectNoWayToExportTheDraft();
  });

  it("after a refusal: shows the integrity alert with the server's reason", async () => {
    editor(failing(422, "Nothing was saved. Part 2 would read differently on the site."));
    await deleteThePart();
    await save();

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("Part 2 would read differently on the site.");
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull();
    expect(saveButton()).not.toHaveAttribute("aria-disabled");
  });

  it.each([
    [503, "Turva could not complete the save."],
    [0, "Could not reach Turva. Check your connection and try again."],
  ])(
    "after a %s: says the save may not have happened, and lets it be tried again",
    async (status, message) => {
      editor(failing(status, message));
      await deleteThePart();
      await save();

      const alert = await screen.findByRole("alert");

      expect(alert).toHaveTextContent("The save may not have happened");
      expect(alert).toHaveTextContent(message);
      expectNoWayToExportTheDraft();
      expect(
        document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
      ).toBeNull();
      expect(saveButton()).not.toHaveAttribute("aria-disabled");
    },
  );

  it("after a 400: shows the server's reason, and says the draft is kept", async () => {
    editor(failing(400, "Each entry needs its text or the id it keeps."));
    await deleteThePart();
    await save();

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("Each entry needs its text or the id it keeps.");
    expect(alert).toHaveTextContent("Your entries have not been cleared.");
  });

  it("moves focus to the alert, so a keyboard or screen reader user hears it", async () => {
    editor(failing(409, "Changed."));
    await deleteThePart();
    await save();

    expect(await screen.findByRole("alert")).toHaveFocus();
  });

  it("keeps the draft nowhere but the page: nothing goes to local or session storage", async () => {
    const local = vi.spyOn(Storage.prototype, "setItem");

    editor(failing(409, "Changed."));
    await deleteThePart();
    await save();
    await screen.findByRole("alert");

    expect(local).not.toHaveBeenCalled();
  });
});

describe("after a conflict", () => {
  type Reopen = (sent: SaveEntry[], openedHead: string) => Promise<void>;

  function withReopen(onConflict: Reopen, onSave: Save = failing(409, "Changed.")) {
    renderWithMantine(
      <SafetyDocumentEditor
        title={TITLE}
        blocks={SAMPLE_DOCUMENT_BLOCKS}
        headSha={HEAD}
        latestHref="/safety-files/riverbank/documents/safety-case-report"
        onSave={onSave}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
        onConflict={onConflict}
      />,
    );
  }

  it("hands what was sent, and the version it was checked against, to the page", async () => {
    const onConflict = vi.fn<Reopen>().mockResolvedValue(undefined);

    withReopen(onConflict);
    await deleteThePart();
    await save();

    await waitFor(() => expect(onConflict).toHaveBeenCalledOnce());

    const [sent, openedHead] = onConflict.mock.calls[0] ?? [];

    expect(openedHead).toBe(HEAD);
    expect(sent?.map((entry) => ("kept" in entry ? entry.kept : "written"))).toEqual([
      0, 1, 2, 4,
    ]);
  });

  it("falls back to the read-only screen, saying why, when the page cannot reopen it", async () => {
    withReopen(
      vi
        .fn<Reopen>()
        .mockRejectedValue(new Error("Turva cannot open the newer version for editing.")),
    );
    await deleteThePart();
    await save();

    const alert = await screen.findByRole("alert");

    expect(alert).toHaveTextContent("Turva cannot open the newer version for editing.");
    expect(alert).toHaveTextContent(CONFLICT);
    expect(screen.getByRole("textbox", { name: TITLE })).toHaveAttribute(
      "contenteditable",
      "false",
    );
    expectNoWayToExportTheDraft();
  });

  it("falls back, saying so, when the newer version takes too long to come", async () => {
    renderWithMantine(
      <SafetyDocumentEditor
        title={TITLE}
        blocks={SAMPLE_DOCUMENT_BLOCKS}
        headSha={HEAD}
        latestHref="/safety-files/riverbank/documents/safety-case-report"
        onSave={failing(409, "Changed.")}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
        onConflict={vi.fn<Reopen>(() => new Promise<void>(() => undefined))}
        timeoutMs={50}
      />,
    );
    await deleteThePart();
    await save();

    const alert = await screen.findByRole("alert", {}, { timeout: 2000 });

    expect(alert).toHaveTextContent("Turva took too long to fetch the newer version.");
    expect(screen.getByRole("button", { name: "Cancel" })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("hands only a conflict to the page, never another failure", async () => {
    const onConflict = vi.fn<Reopen>().mockResolvedValue(undefined);

    withReopen(onConflict, failing(403, "You no longer have editing rights."));
    await deleteThePart();
    await save();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You can no longer edit this document",
    );
    expect(onConflict).not.toHaveBeenCalled();
  });
});

describe("cancelling", () => {
  it("leaves at once when nothing has changed", async () => {
    const { onCancel } = editor();

    await lockedPart(SAMPLE_HTML_PART);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks first when something has changed, and discards only once confirmed", async () => {
    const { onCancel } = editor();

    await deleteThePart();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    const dialog = await screen.findByRole("dialog", { name: "Discard your changes?" });

    await userEvent.click(within(dialog).getByRole("button", { name: "Keep editing" }));

    expect(onCancel).not.toHaveBeenCalled();
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Discard your changes?" })).getByRole(
        "button",
        { name: "Discard changes" },
      ),
    );

    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("warns before the tab is closed with changes unsaved", async () => {
    editor();
    await deleteThePart();

    const leaving = new Event("beforeunload", { cancelable: true });

    window.dispatchEvent(leaving);

    expect(leaving.defaultPrevented).toBe(true);
  });
});

describe("leaving the page", () => {
  function inARouter() {
    const router = createMemoryRouter(
      [
        {
          path: "/document",
          element: (
            <>
              <Link to="/elsewhere">Elsewhere</Link>
              <SafetyDocumentEditor
                title={TITLE}
                blocks={SAMPLE_DOCUMENT_BLOCKS}
                headSha={HEAD}
                latestHref="/document"
                onSave={vi.fn<Save>().mockResolvedValue(undefined)}
                onSaved={vi.fn()}
                onCancel={vi.fn()}
              />
            </>
          ),
        },
        { path: "/elsewhere", element: <p>Another page</p> },
      ],
      { initialEntries: ["/elsewhere", "/document"], initialIndex: 1 },
    );

    renderWithMantine(<RouterProvider router={router} />);

    return router;
  }

  it("asks before a link leaves changes unsaved, and Stay keeps them", async () => {
    inARouter();
    await deleteThePart();

    await userEvent.click(screen.getByRole("link", { name: "Elsewhere" }));
    await userEvent.click(
      within(await screen.findByRole("dialog", { name: "Leave this page?" })).getByRole(
        "button",
        { name: "Stay" },
      ),
    );

    expect(screen.queryByText("Another page")).toBeNull();
    expect(
      document.querySelector(`[data-locked-part="${String(SAMPLE_HTML_PART)}"]`),
    ).toBeNull();
  });

  it("asks before the back button leaves changes unsaved", async () => {
    const router = inARouter();

    await deleteThePart();
    await act(() => router.navigate(-1));

    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/document");
  });

  it("lets a link go at once when nothing has changed", async () => {
    inARouter();
    await lockedPart(SAMPLE_HTML_PART);

    await userEvent.click(screen.getByRole("link", { name: "Elsewhere" }));

    expect(await screen.findByText("Another page")).toBeInTheDocument();
  });
});

describe("read-only", () => {
  it("offers no Save or Cancel, and nothing can be typed, for somebody who may only read", async () => {
    renderWithMantine(
      <SafetyDocumentEditor
        title={TITLE}
        blocks={SAMPLE_DOCUMENT_BLOCKS}
        headSha={HEAD}
        latestHref="/latest"
        onSave={vi.fn()}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
        readOnly
      />,
    );

    expect(await screen.findByRole("textbox", { name: TITLE })).toHaveAttribute(
      "contenteditable",
      "false",
    );
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });
});

describe("review: a save's answer, and the draft while it is sent", () => {
  // Text was read-only while a save was sent, until 16 December 2026: the
  // fields stay editable now, as Turva's forms do, and a save that answers
  // after more was typed never closes the editor over it.
  it("lets text be typed while a save is sent", async () => {
    editor(heldSave().onSave);
    await deleteThePart();
    await save();

    expect(screen.getByRole("textbox", { name: TITLE })).toHaveAttribute(
      "contenteditable",
      "true",
    );
  });

  it("closes the editor through onSaved when nothing was typed after Save", async () => {
    const held = heldSave();
    const { onSaved } = editor(held.onSave);

    await deleteThePart();
    await save();
    await act(async () => held.answer());

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  });

  it("stays open after a save that answers once more was typed, and says so", async () => {
    const held = heldSave();
    const { onSaved, onCancel } = editor(held.onSave);

    await deleteThePart();
    await save();
    typeALine("Typed while the save was sent.");
    await act(async () => held.answer());

    expect(await screen.findByText(BEHIND.title)).toBeVisible();
    expect(screen.getByText("Typed while the save was sent.")).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    // The draft belongs to the version before the save: never saved again.
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("textbox", { name: TITLE })).toHaveAttribute(
      "contenteditable",
      "false",
    );

    // Throwing the newer text away shows the saved version, not the one opened.
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const dialog = await screen.findByRole("dialog", { name: "Discard your changes?" });

    expect(dialog).toHaveTextContent("What you typed after pressing Save will be thrown away.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Discard changes" }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("still warns before the tab is closed while the newer text is unsaved", async () => {
    const held = heldSave();

    editor(held.onSave);
    await deleteThePart();
    await save();
    typeALine("Typed while the save was sent.");
    await act(async () => held.answer());
    await screen.findByText(BEHIND.title);

    const leaving = new Event("beforeunload", { cancelable: true });

    window.dispatchEvent(leaving);

    expect(leaving.defaultPrevented).toBe(true);
  });

  it("says the save may not have happened when no answer comes, and holds Save", async () => {
    const onSave = vi.fn<Save>(() => new Promise<void>(() => undefined));

    editor(onSave, vi.fn(), 20);
    await deleteThePart();
    await save();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The save may not have happened",
    );
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");

    await save();

    expect(onSave).toHaveBeenCalledOnce();
  });

  it.each([401, 404, 429])(
    "says nothing was saved for a %s, which Turva refuses before writing",
    (status) => {
      expect(outcomeOf(new ApiError(status, "Refused."))).toEqual({
        kind: "rejected",
        detail: "Refused.",
      });
    },
  );

  it("counts the parts that need attention, apart from a refused save", () => {
    // Each part shows its own error; the count goes at the top, and is not
    // an outcome of its own.
    expect(partsNeedingAttention(new UndecidedChangesError(2))).toBe(2);
    expect(partsNeedingAttention(new UncheckedPartsError([3, 4]))).toBe(2);
    expect(refusalOf(new UndecidedChangesError(2))).toEqual({ kind: "none" });
    expect(partsNeedingAttention(new DocumentIntegrityError("Nothing was saved."))).toBeNull();
    expect(partsNeedingAttention(new TypeError("Cannot read"))).toBeNull();
  });

  it("carries whether the browser's refusal already says how to put it right", () => {
    const says = new DocumentIntegrityError("Nothing was saved. Remove it.", [], {
      saysWhatToDo: true,
    });
    const vague = new DocumentIntegrityError("Nothing was saved. It would read differently.");

    expect(refusalOf(says)).toEqual({
      kind: "refused",
      failure: { kind: "not-saved", detail: says.message, saysWhatToDo: true },
    });
    expect(refusalOf(vague)).toEqual({
      kind: "refused",
      failure: { kind: "not-saved", detail: vague.message, saysWhatToDo: false },
    });
  });

  it("shows the alert for an unexpected failure while the save is prepared", () => {
    expect(refusalOf(new TypeError("Cannot read properties of undefined"))).toEqual({
      kind: "refused",
      failure: {
        kind: "not-saved",
        detail:
          "Nothing was saved. Turva could not prepare the save: Cannot read properties of undefined",
      },
    });
  });
});
