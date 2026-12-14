import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorView } from "@tiptap/pm/view";
import { Editor } from "@tiptap/core";
import { renderWithMantine, expectFieldNotice } from "@/test/test-utils";
import MarkdownEditor, { type DocumentDraft } from "./MarkdownEditor";
import { classifyBlocks, unlockedMarkdown, type OpenedBlock } from "./blocks";
import { markdownEditorExtensions } from "./extensions";
import { opened } from "./sampleDocument";

/** One part, as the server would send it. */
function one(text: string, overrides: Partial<OpenedBlock> = {}): OpenedBlock[] {
  return [opened(0, text, overrides)];
}

/** Whether the browser opens every part as formatted text. */
function opensWhole(blocks: OpenedBlock[]): boolean {
  return classifyBlocks(blocks).every((each) => each.editable);
}

/** The Markdown of every part the draft would write, joined as the file holds them. */
function written(draft: DocumentDraft | undefined): string {
  return (draft?.prepareSave() ?? [])
    .flatMap((entry) => ("text" in entry ? [entry.text] : []))
    .join("\n\n");
}

/** A draft-change spy, typed so its calls hold drafts. */
function drafts() {
  return vi.fn<(draft: DocumentDraft) => void>();
}

function serialised(source: string): string {
  const editor = new Editor({
    extensions: markdownEditorExtensions(),
    content: source,
    contentType: "markdown",
  });
  try {
    return editor.getMarkdown();
  } finally {
    editor.destroy();
  }
}

describe("evidence editor integrity (TH-001)", () => {
  it("keeps the standalone sign-off note and its blank-headed table in rich editing", () => {
    const blocks = [
      opened(0, "## 6. Conclusion and sign-off", { kind: "heading" }),
      opened(
        1,
        "<!-- This section is completed by the Clinical Safety Officer at approval. -->",
        { kind: "html" },
      ),
      opened(
        2,
        "|                           |                |\n| ------------------------- | -------------- |\n| Clinical Safety Officer   | Dr Anita Patel |\n| Professional registration | GMC 7654321    |",
        { kind: "table" },
      ),
    ];
    expect(opensWhole(blocks)).toBe(true);
  });
  it("revokes editing when the read-only state changes", async () => {
    const onDraftChange = drafts();
    const blocks = one("Retained narrative");
    const { rerender } = renderWithMantine(
      <MarkdownEditor label="Evidence" blocks={blocks} onDraftChange={onDraftChange} />,
    );
    expect(await screen.findByRole("textbox", { name: "Evidence" })).toHaveAttribute(
      "contenteditable",
      "true",
    );
    rerender(
      <MarkdownEditor
        label="Evidence"
        blocks={blocks}
        onDraftChange={onDraftChange}
        readOnly
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Evidence" })).toHaveAttribute(
        "contenteditable",
        "false",
      ),
    );
    expect(screen.getByRole("textbox", { name: "Evidence" })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
    expect(screen.queryByLabelText("Bold")).not.toBeInTheDocument();
    expect(onDraftChange.mock.lastCall?.[0].changed).toBe(false);
  });

  it("detects the loss of punctuation-only notes, not just missing words", () => {
    expect(opensWhole(one("Dose <!-- >= --> 5 mg."))).toBe(false);
  });

  it.each([
    "[diagram](diagram)",
    "[#evidence](#evidence)",
    "[/safety](/safety)",
    "[not-an-email](mailto:not-an-email)",
  ])("does not turn an explicit reference into ordinary text: %s", (reference) => {
    expect(serialised(reference)).toBe(reference);
  });

  it.each([
    "`[https://example.test](https://example.test)`",
    "```\n[https://example.test](https://example.test)\n```",
  ])("does not rewrite link-like examples inside code: %s", (source) => {
    expect(serialised(source)).toBe(source);
  });

  it.each([
    '<img src="https://blocked.example.test/scan.png">',
    "[![Diagram](https://blocked.example.test/scan.png)](https://example.test)",
    '<div data-html-comment data-body="forged">Retained?</div>',
  ])("refuses HTML/resources before creating browser elements: %s", (value) => {
    // The server's reading arrives with the part; building it here is the
    // fixture's work, before the check starts.
    const blocks = one(value);
    const create = vi.spyOn(document, "createElement");
    try {
      expect(opensWhole(blocks)).toBe(false);
      expect(create).not.toHaveBeenCalled();
    } finally {
      create.mockRestore();
    }
  });

  it.each([
    ["Do **not** deploy before review."],
    ["Read [supplier evidence](https://example.test/evidence?id=4&version=2)."],
    ["## Notes", "<!-- >= 5 is a review threshold, not a decision. -->", "Draft only."],
  ])("keeps supported punctuation, emphasis and references: %s", (...parts) => {
    const kinds = ["heading", "html", "paragraph"] as const;
    const blocks = parts.map((text, id) =>
      opened(id, text, { kind: parts.length > 1 ? kinds[id] : "paragraph" }),
    );

    expect(opensWhole(blocks)).toBe(true);
  });

  it("offers no Markdown editing for a locked part: a part is unlocked whole", () => {
    renderWithMantine(
      <MarkdownEditor
        label="Evidence"
        blocks={one("Before <!-- an inline review note --> after.")}
        onDraftChange={vi.fn()}
      />,
    );

    expect(screen.getByText("This part is locked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More for this locked part" })).toBeNull();
  });

  it("moves into the editor once a part is unlocked, and freezes it when read-only", async () => {
    const blocks = one("Before <!-- an inline review note --> after.");
    const view = (readOnly: boolean) => (
      <MarkdownEditor
        label="Evidence"
        blocks={blocks}
        onDraftChange={vi.fn()}
        readOnly={readOnly}
      />
    );
    const { rerender } = renderWithMantine(view(false));

    await userEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));
    await userEvent.click(await screen.findByRole("button", { name: "Unlock and edit" }));

    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Evidence" })).toHaveFocus(),
    );

    rerender(view(true));

    expect(screen.getByRole("checkbox", { name: "I have checked this part" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Put back the original" })).toBeNull();
  });

  it("pastes formatted content through the allowlist, never as the editor's own HTML", async () => {
    const onDraftChange = drafts();
    renderWithMantine(
      <MarkdownEditor label="Evidence" blocks={one("Draft.")} onDraftChange={onDraftChange} />,
    );
    const input = await screen.findByRole("textbox", { name: "Evidence" });
    // jsdom has no layout to scroll to; the browser story scrolls for real.
    const scroll = vi
      .spyOn(EditorView.prototype, "coordsAtPos")
      .mockReturnValue({ left: 0, right: 0, top: 0, bottom: 0 });
    const parseHtml = vi.spyOn(EditorView.prototype, "pasteHTML");
    try {
      fireEvent.paste(input, {
        clipboardData: {
          getData: (type: string) =>
            type === "text/plain"
              ? "Review the dose."
              : type === "text/html"
                ? '<img src="https://blocked.example.test/scan.png"><p><b>Review</b> the dose.</p><script>window.pasted = true</script>'
                : "",
        },
      });
      expect(input.querySelector("strong")).toHaveTextContent("Review");
      expect(document.querySelector("img, iframe, script")).toBeNull();
      expect(parseHtml).not.toHaveBeenCalled();
      expectFieldNotice(
        "Pasted with its formatting",
        "Its headings, bold and italic text, lists, tables and links were kept. Review it before saving. Left out: images, scripts and embedded content.",
      );
      expect(written(onDraftChange.mock.lastCall?.[0])).toContain("**Review** the dose.");
    } finally {
      scroll.mockRestore();
      parseHtml.mockRestore();
    }
  });

  it("pastes the plain text when the HTML holds nothing the editor can show", async () => {
    renderWithMantine(
      <MarkdownEditor label="Evidence" blocks={one("Draft.")} onDraftChange={vi.fn()} />,
    );
    const input = await screen.findByRole("textbox", { name: "Evidence" });
    const paste = vi.spyOn(EditorView.prototype, "pasteText").mockReturnValue(true);
    try {
      fireEvent.paste(input, {
        clipboardData: {
          getData: (type: string) =>
            type === "text/plain"
              ? "A scan"
              : type === "text/html"
                ? '<img src="https://blocked.example.test/scan.png" alt="A scan">'
                : "",
        },
      });
      expect(paste).toHaveBeenCalledExactlyOnceWith("A scan");
      expect(document.querySelector("img")).toBeNull();
      expect(screen.getByRole("status")).toHaveTextContent("Pasted as plain text");
    } finally {
      paste.mockRestore();
    }
  });

  it("takes out characters nobody can see, and turns a tab into spaces, when pasting", async () => {
    renderWithMantine(
      <MarkdownEditor label="Evidence" blocks={one("Draft.")} onDraftChange={vi.fn()} />,
    );
    const input = await screen.findByRole("textbox", { name: "Evidence" });
    const paste = vi.spyOn(EditorView.prototype, "pasteText").mockReturnValue(true);
    try {
      fireEvent.paste(input, {
        clipboardData: {
          getData: (type: string) =>
            type === "text/plain" ? "Give\u200b 5\u202emg\tdaily." : "",
        },
      });
      expect(paste).toHaveBeenCalledExactlyOnceWith("Give 5mg    daily.");
      expectFieldNotice(
        "Pasted with hidden characters taken out",
        "Characters that cannot be seen were taken out of what you pasted: a zero-width space and a right-to-left override. One changes the order text is shown in, so check the words read as you expect.",
      );
    } finally {
      paste.mockRestore();
    }
  });

  it("names a zero-width space taken out of a paste, and says nothing visible changed", async () => {
    renderWithMantine(
      <MarkdownEditor label="Evidence" blocks={one("Draft.")} onDraftChange={vi.fn()} />,
    );
    const input = await screen.findByRole("textbox", { name: "Evidence" });
    const paste = vi.spyOn(EditorView.prototype, "pasteText").mockReturnValue(true);
    try {
      fireEvent.paste(input, {
        clipboardData: {
          getData: (type: string) => (type === "text/plain" ? "Dose\u200bfive mg" : ""),
        },
      });
      expect(paste).toHaveBeenCalledExactlyOnceWith("Dosefive mg");
      expectFieldNotice(
        "Pasted with hidden characters taken out",
        "A zero-width space, which cannot be seen, was taken out of what you pasted. Nothing you can see has changed.",
      );
    } finally {
      paste.mockRestore();
    }
  });

  it("says nothing when pasted text had nothing to take out", async () => {
    renderWithMantine(
      <MarkdownEditor label="Evidence" blocks={one("Draft.")} onDraftChange={vi.fn()} />,
    );
    const input = await screen.findByRole("textbox", { name: "Evidence" });
    const paste = vi.spyOn(EditorView.prototype, "pasteText").mockReturnValue(true);
    try {
      fireEvent.paste(input, {
        clipboardData: { getData: (type: string) => (type === "text/plain" ? "Daily." : "") },
      });
      expect(paste).toHaveBeenCalledExactlyOnceWith("Daily.");
      expect(screen.queryByRole("status")).toBeNull();
    } finally {
      paste.mockRestore();
    }
  });

  it("does not insert an image-only clipboard or external drop", async () => {
    const onDraftChange = drafts();
    renderWithMantine(
      <MarkdownEditor
        label="Evidence"
        blocks={one("Retained narrative")}
        onDraftChange={onDraftChange}
      />,
    );
    const input = await screen.findByRole("textbox", { name: "Evidence" });
    fireEvent.paste(input, { clipboardData: { getData: () => "" } });
    expect(screen.getByRole("status")).toHaveTextContent("Nothing was inserted");
    fireEvent.drop(input, {
      dataTransfer: { getData: () => '<img src="https://blocked.example.test/drop.png">' },
    });
    expect(input).toHaveTextContent("Retained narrative");
    expect(input.querySelector("img,iframe")).toBeNull();
    expect(onDraftChange.mock.lastCall?.[0].changed).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent(
      "instead of dropping external content",
    );
  });

  it("retains the mounted draft until another document/version is intentionally opened", async () => {
    const onDraftChange = drafts();
    const incoming = one("Incoming version", { sha256: "fictional hash incoming" });
    const { rerender } = renderWithMantine(
      <MarkdownEditor
        key="opened-head"
        label="Evidence"
        blocks={one("Opened narrative")}
        onDraftChange={onDraftChange}
      />,
    );
    await screen.findByRole("textbox", { name: "Evidence" });
    rerender(
      <MarkdownEditor
        key="opened-head"
        label="Evidence"
        blocks={incoming}
        onDraftChange={onDraftChange}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Evidence" })).toHaveTextContent(
      "Opened narrative",
    );
    expect(screen.getByRole("textbox", { name: "Evidence" })).not.toHaveTextContent(
      "Incoming version",
    );
    rerender(
      <MarkdownEditor
        key="intentionally-opened-head"
        label="Evidence"
        blocks={incoming}
        onDraftChange={onDraftChange}
      />,
    );
    expect(await screen.findByRole("textbox", { name: "Evidence" })).toHaveTextContent(
      "Incoming version",
    );
  });

  it("shows a part it cannot keep as a locked part, read-only, with nothing offered", () => {
    const onDraftChange = drafts();

    renderWithMantine(
      <MarkdownEditor
        label="Evidence"
        blocks={one("Before <!-- inline --> after.")}
        onDraftChange={onDraftChange}
        readOnly
      />,
    );

    // Drawn as the hazard page draws a narrative, never in a box to edit.
    expect(screen.getByTestId("protected-part")).toHaveTextContent(/Before.*after\./);
    expect(screen.queryByRole("button", { name: "Unlock to edit" })).not.toBeInTheDocument();
    expect(document.querySelector('[contenteditable="true"], textarea')).toBeNull();
    expect(onDraftChange.mock.lastCall?.[0].changed ?? false).toBe(false);
  });

  it.each([
    "Before <!-- an inline review note --> after.",
    "![Reviewed diagram](evidence/diagram.png)",
    '<iframe src="https://blocked.example.test/evidence"></iframe>',
  ])("keeps a part it cannot hold as a locked part, never as Markdown: %s", async (value) => {
    const user = userEvent.setup();
    const onDraftChange = drafts();

    renderWithMantine(
      <MarkdownEditor label="Evidence" blocks={one(value)} onDraftChange={onDraftChange} />,
    );

    expect(screen.getByText("This part is locked")).toBeInTheDocument();
    expect(document.querySelector("textarea, iframe, img")).toBeNull();
    expect(onDraftChange.mock.lastCall?.[0].changed).toBe(false);

    await user.click(screen.getByRole("button", { name: "Unlock to edit" }));
    await user.click(await screen.findByRole("button", { name: "Unlock and edit" }));

    const input = await screen.findByRole("textbox", { name: "Evidence" });

    expect(input).toHaveAttribute("contenteditable", "true");
    expect(document.querySelector("iframe, img")).toBeNull();
    // Saved only once its box is ticked, as the editor's own copy.
    await user.click(screen.getByRole("checkbox", { name: "I have checked this part" }));
    expect(written(onDraftChange.mock.lastCall?.[0])).toBe(unlockedMarkdown(value).trimEnd());
  });
});
