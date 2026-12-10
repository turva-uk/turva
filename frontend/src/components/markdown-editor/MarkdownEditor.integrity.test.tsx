import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorView } from "@tiptap/pm/view";
import { Editor } from "@tiptap/core";
import { renderWithMantine, expectFieldNotice } from "@/test/test-utils";
import MarkdownEditor from "./MarkdownEditor";
import { classifyField, unlockedMarkdown } from "./blocks";
import { markdownEditorExtensions } from "./extensions";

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
    const source =
      "## 6. Conclusion and sign-off\n\n<!-- This section is completed by the Clinical Safety Officer at approval. -->\n\n|                           |                |\n| ------------------------- | -------------- |\n| Clinical Safety Officer   | Dr Anita Patel |\n| Professional registration | GMC 7654321    |\n";
    expect(classifyField(source).editable).toBe(true);
  });
  it("revokes editing when the read-only state changes", async () => {
    const onChange = vi.fn();
    const { rerender } = renderWithMantine(
      <MarkdownEditor label="Evidence" value="Retained narrative" onChange={onChange} />,
    );
    expect(await screen.findByRole("textbox", { name: "Evidence" })).toHaveAttribute(
      "contenteditable",
      "true",
    );
    rerender(
      <MarkdownEditor
        label="Evidence"
        value="Retained narrative"
        onChange={onChange}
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
    expect(onChange).not.toHaveBeenCalled();
  });

  it("detects the loss of punctuation-only notes, not just missing words", () => {
    expect(classifyField("Dose <!-- >= --> 5 mg.").editable).toBe(false);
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
    const create = vi.spyOn(document, "createElement");
    try {
      expect(classifyField(value).editable).toBe(false);
      expect(create).not.toHaveBeenCalled();
    } finally {
      create.mockRestore();
    }
  });

  it.each([
    "Do **not** deploy before review.",
    "Read [supplier evidence](https://example.test/evidence?id=4&version=2).",
    "## Notes\n\n<!-- >= 5 is a review threshold, not a decision. -->\n\nDraft only.",
  ])("keeps supported punctuation, emphasis and references: %s", (value) => {
    expect(classifyField(value).editable).toBe(true);
  });

  it("locks a narrative holding < or >, which the editor would write as &lt; and &gt;", () => {
    // Both forms read the same, but a narrative has no server reading to
    // check against, so it opens as formatted text only when saving it
    // untouched would change no character.
    expect(classifyField("Review if dose >= 5 mg and < 10 mg.")).toEqual({
      editable: false,
      reason: "it is not written as the editor writes it",
    });
  });

  it("offers no Markdown editing for a locked narrative: a narrative is unlocked whole", () => {
    renderWithMantine(
      <MarkdownEditor
        label="Evidence"
        value="Before <!-- an inline review note --> after."
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByText("This part is locked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More for this locked part" })).toBeNull();
  });

  it("moves into the editor once a narrative is unlocked, and freezes it when read-only", async () => {
    const value = "Before <!-- an inline review note --> after.";
    const view = (readOnly: boolean) => (
      <MarkdownEditor label="Evidence" value={value} onChange={vi.fn()} readOnly={readOnly} />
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
    const onChange = vi.fn();
    renderWithMantine(<MarkdownEditor label="Evidence" value="Draft." onChange={onChange} />);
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
      expect(onChange).toHaveBeenLastCalledWith(
        expect.stringContaining("**Review** the dose."),
      );
    } finally {
      scroll.mockRestore();
      parseHtml.mockRestore();
    }
  });

  it("pastes the plain text when the HTML holds nothing the editor can show", async () => {
    renderWithMantine(<MarkdownEditor label="Evidence" value="Draft. " onChange={vi.fn()} />);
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
    renderWithMantine(<MarkdownEditor label="Evidence" value="Draft. " onChange={vi.fn()} />);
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
    renderWithMantine(<MarkdownEditor label="Evidence" value="Draft. " onChange={vi.fn()} />);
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
    renderWithMantine(<MarkdownEditor label="Evidence" value="Draft. " onChange={vi.fn()} />);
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
    const onChange = vi.fn();
    renderWithMantine(
      <MarkdownEditor label="Evidence" value="Retained narrative" onChange={onChange} />,
    );
    const input = await screen.findByRole("textbox", { name: "Evidence" });
    fireEvent.paste(input, { clipboardData: { getData: () => "" } });
    expect(screen.getByRole("status")).toHaveTextContent("Nothing was inserted");
    fireEvent.drop(input, {
      dataTransfer: { getData: () => '<img src="https://blocked.example.test/drop.png">' },
    });
    expect(input).toHaveTextContent("Retained narrative");
    expect(input.querySelector("img,iframe")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "instead of dropping external content",
    );
  });

  it("retains the mounted draft until another document/version is intentionally opened", async () => {
    const onChange = vi.fn();
    const { rerender } = renderWithMantine(
      <MarkdownEditor
        key="opened-head"
        label="Evidence"
        value="Opened narrative"
        onChange={onChange}
      />,
    );
    await screen.findByRole("textbox", { name: "Evidence" });
    rerender(
      <MarkdownEditor
        key="opened-head"
        label="Evidence"
        value="Incoming version"
        onChange={onChange}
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
        value="Incoming version"
        onChange={onChange}
      />,
    );
    expect(await screen.findByRole("textbox", { name: "Evidence" })).toHaveTextContent(
      "Incoming version",
    );
  });

  it("shows a narrative it cannot keep as one locked part, read-only, with nothing offered", () => {
    const onChange = vi.fn();
    const value = "Before <!-- inline --> after.";

    renderWithMantine(
      <MarkdownEditor label="Evidence" value={value} onChange={onChange} readOnly />,
    );

    // Drawn as the hazard page draws a narrative, never in a box to edit.
    expect(screen.getByTestId("protected-part")).toHaveTextContent(/Before.*after\./);
    expect(screen.queryByRole("button", { name: "Unlock to edit" })).not.toBeInTheDocument();
    expect(document.querySelector('[contenteditable="true"], textarea')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    "Before <!-- an inline review note --> after.",
    "![Reviewed diagram](evidence/diagram.png)",
    '<iframe src="https://blocked.example.test/evidence"></iframe>',
  ])(
    "keeps a narrative it cannot hold as one locked part, never as Markdown: %s",
    async (value) => {
      const user = userEvent.setup();
      const onChange = vi.fn();

      renderWithMantine(<MarkdownEditor label="Evidence" value={value} onChange={onChange} />);

      expect(screen.getByText("This part is locked")).toBeInTheDocument();
      expect(
        document.querySelector('[contenteditable="true"], textarea, iframe, img'),
      ).toBeNull();
      expect(onChange).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Unlock to edit" }));
      await user.click(await screen.findByRole("button", { name: "Unlock and edit" }));

      const input = await screen.findByRole("textbox", { name: "Evidence" });

      expect(input).toHaveAttribute("contenteditable", "true");
      expect(document.querySelector("iframe, img")).toBeNull();
      expect(onChange).toHaveBeenCalledWith(unlockedMarkdown(value));
    },
  );
});
