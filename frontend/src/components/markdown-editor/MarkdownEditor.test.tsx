import fs from "node:fs";
import path from "node:path";

/**
 * MarkdownEditor Component Tests
 *
 * The editor opens on the blocks the server sends, here built with
 * `opened()` from the sample document, and hands back a draft whose
 * save says what was written.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectHoverHint, renderWithMantine } from "@/test/test-utils";
import { LAYOUT_STICKY_TOP } from "@/components/layouts/layoutConstants";
import type { OpenedBlock } from "./blocks";
import MarkdownEditor, { type DocumentDraft } from "./MarkdownEditor";
import { opened } from "./sampleDocument";

/** One paragraph, as the server would send it. */
const TEXT: readonly OpenedBlock[] = [opened(0, "Some text")];

/** The Markdown of every part the draft would write, joined as the file holds them. */
function written(draft: DocumentDraft | undefined): string {
  return (draft?.prepareSave() ?? [])
    .flatMap((entry) => ("text" in entry ? [entry.text] : []))
    .join("\n\n");
}

describe("MarkdownEditor", () => {
  it("shows its label and renders the Markdown it is given", async () => {
    renderWithMantine(
      <MarkdownEditor
        label="Residual risk statement"
        blocks={[
          opened(0, "## Residual risk", { kind: "heading" }),
          opened(1, "Two hazards remain at **level 3**."),
        ]}
        onDraftChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Residual risk statement")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Residual risk" })).toBeInTheDocument();
    expect(screen.getByText("level 3").tagName).toBe("STRONG");
  });

  it("names the editable area for a screen reader", async () => {
    renderWithMantine(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />);

    expect(await screen.findByRole("textbox", { name: "Notes" })).toBeInTheDocument();
  });

  it("names each toolbar button in the app's tooltip, never the browser's", async () => {
    renderWithMantine(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />);

    for (const name of ["Bold", "Link", "Insert a table"]) {
      await expectHoverHint(await screen.findByLabelText(name), name);
    }
  });

  it("offers formatting, unless it is read-only", async () => {
    const { unmount } = renderWithMantine(
      <MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />,
    );
    expect(await screen.findByLabelText("Bold")).toBeInTheDocument();
    unmount();

    renderWithMantine(
      <MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} readOnly />,
    );
    expect(screen.queryByLabelText("Bold")).not.toBeInTheDocument();
  });

  it("offers underline and strikethrough after italic only where the site shows them", async () => {
    const { unmount } = renderWithMantine(
      <MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} marks />,
    );
    const names = (await screen.findAllByRole("button")).map((button) =>
      button.getAttribute("aria-label"),
    );

    expect(names.slice(names.indexOf("Bold"), names.indexOf("Bold") + 4)).toEqual([
      "Bold",
      "Italic",
      "Underline",
      "Strikethrough",
    ]);
    unmount();

    renderWithMantine(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />);
    expect(await screen.findByLabelText("Bold")).toBeInTheDocument();
    expect(screen.queryByLabelText("Underline")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Strikethrough")).not.toBeInTheDocument();
  });

  it("keeps its toolbar in view while a long document is scrolled", async () => {
    renderWithMantine(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />);

    const toolbar = (await screen.findByLabelText("Bold")).closest(
      ".mantine-RichTextEditor-toolbar",
    );

    expect(toolbar).toHaveAttribute("data-sticky");
    // Up through the page's top padding, so no text shows above it.
    expect(toolbar?.getAttribute("style")).toContain(LAYOUT_STICKY_TOP);
  });

  // Mantine lifts every div in the document to 2, which takes effect on a
  // positioned box such as a striped card, so the bar must sit above that.
  it("keeps its toolbar above the document's cards as they scroll under it", async () => {
    renderWithMantine(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />);

    const toolbar = (await screen.findByLabelText("Bold")).closest(
      ".mantine-RichTextEditor-toolbar",
    );
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "MarkdownEditor.module.css"),
      "utf-8",
    );

    expect(toolbar?.getAttribute("class")).toMatch(/toolbar/);
    expect(css).toMatch(/\.toolbar\s*{[^}]*z-index:\s*3;/);
  });

  it("keeps a document's writing area its own height unless asked for the taller one", async () => {
    const { rerender } = renderWithMantine(
      <MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />,
    );
    await screen.findByRole("textbox", { name: "Notes" });

    expect(screen.getByTestId("editor-writing-area")).not.toHaveAttribute("data-tall");

    rerender(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} tall />);

    expect(screen.getByTestId("editor-writing-area")).toHaveAttribute("data-tall", "true");
  });

  describe("table controls", () => {
    const ROWS_AND_COLUMNS = [
      "Add a row above",
      "Add a row below",
      "Delete the row",
      "Add a column to the left",
      "Add a column to the right",
      "Delete the column",
    ];

    it("offers to insert a table while the cursor is not in one", async () => {
      renderWithMantine(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />);

      expect(await screen.findByRole("button", { name: "Insert a table" })).toBeInTheDocument();
      for (const name of ROWS_AND_COLUMNS) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
    });

    it("inserts a table, and offers its rows and columns with the cursor in it", async () => {
      const onDraftChange = vi.fn<(draft: DocumentDraft) => void>();
      renderWithMantine(
        <MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={onDraftChange} />,
      );

      await userEvent.click(await screen.findByRole("button", { name: "Insert a table" }));

      await waitFor(() =>
        expect(written(onDraftChange.mock.lastCall?.[0])).toMatch(/^\|.*\|\n\|\s*-+/m),
      );
      for (const name of ROWS_AND_COLUMNS) {
        expect(await screen.findByRole("button", { name })).toBeInTheDocument();
      }
    });

    it("adds a row below, and writes it in the Markdown", async () => {
      const onDraftChange = vi.fn<(draft: DocumentDraft) => void>();
      renderWithMantine(
        <MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={onDraftChange} />,
      );
      await userEvent.click(await screen.findByRole("button", { name: "Insert a table" }));
      const before = written(onDraftChange.mock.lastCall?.[0]);

      await userEvent.click(await screen.findByRole("button", { name: "Add a row below" }));

      const after = written(onDraftChange.mock.lastCall?.[0]);
      const lines = (text: string) =>
        text.split("\n").filter((line) => line.trim().startsWith("|"));
      expect(lines(after)).toHaveLength(lines(before).length + 1);
    });

    it("offers no merging of cells, which Markdown cannot hold", async () => {
      renderWithMantine(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />);
      await userEvent.click(await screen.findByRole("button", { name: "Insert a table" }));

      expect(screen.queryByRole("button", { name: /merge/i })).not.toBeInTheDocument();
    });

    it("offers no table controls when read-only", () => {
      renderWithMantine(
        <MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} readOnly />,
      );

      expect(screen.queryByRole("button", { name: "Insert a table" })).not.toBeInTheDocument();
    });
  });
});

// The fills, `--<name>-color`, are below the 3:1 a line needs on the dark
// card, so every line here takes a status word colour, `--<name>-text-color`.
describe("MarkdownEditor.module.css line colours", () => {
  const css = fs.readFileSync(
    path.join(import.meta.dirname, "MarkdownEditor.module.css"),
    "utf-8",
  );

  it("uses no status fill for a line", () => {
    expect(css).not.toMatch(/var\(--(success|warning|outstanding|info|accent|alert)-color\)/);
  });
});

// Mantine paints the editor in the page's own colour, so in dark mode it
// sank into the page. It takes a text field's look there instead.
describe("MarkdownEditor.module.css in dark mode", () => {
  const css = fs.readFileSync(
    path.join(import.meta.dirname, "MarkdownEditor.module.css"),
    "utf-8",
  );

  it("fills the writing area as a text field is filled", () => {
    expect(css).toMatch(
      /\[data-mantine-color-scheme="dark"\] \.content :global\(\.mantine-RichTextEditor-content\)\s*{[^}]*background-color:\s*var\(--mantine-color-default\);/,
    );
  });

  it("borders the editor as a text field is bordered, and in the focus colour while typing", () => {
    expect(css).toMatch(
      /\[data-mantine-color-scheme="dark"\] \.editor\s*{[^}]*border-color:\s*var\(--mantine-color-primary-9\);/,
    );
    expect(css).toMatch(
      /\[data-mantine-color-scheme="dark"\] \.editor:has\(:global\(\.ProseMirror\):focus\)\s*{[^}]*border-color:\s*var\(--mantine-color-primary-4\);/,
    );
  });

  // Mantine rounds every corner of the writing area, so under a toolbar of
  // another colour its top corners left a dark notch.
  it("squares the writing area's top corners where the toolbar sits above it", () => {
    expect(css).toMatch(
      /\.editor:has\(\.toolbar\) \.content :global\(\.mantine-RichTextEditor-content\)\s*{[^}]*border-start-start-radius:\s*0;[^}]*border-start-end-radius:\s*0;/,
    );
  });

  it("draws the toolbar in the card colour, one step darker than the writing area", () => {
    expect(css).toMatch(
      /\[data-mantine-color-scheme="dark"\] \.toolbar\s*{[^}]*background-color:\s*var\(--card-bg\);/,
    );
  });

  it("puts the class the dark rules use on the editor itself", () => {
    renderWithMantine(<MarkdownEditor label="Notes" blocks={TEXT} onDraftChange={vi.fn()} />);

    const writing = screen.getByTestId("editor-writing-area");

    expect(writing.closest(".mantine-RichTextEditor-root")?.className).toMatch(/editor/);
  });
});
