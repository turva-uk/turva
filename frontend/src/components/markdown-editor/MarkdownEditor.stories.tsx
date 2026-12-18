/**
 * MarkdownEditor Storybook Stories
 *
 * The editor opens on the parts the server sends, built here with
 * `opened()`. A locked part, and unlocking it, are in the Document stories.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { useState } from "react";
import { Button, Stack } from "@mantine/core";
import { StoryNote } from "@/stories/variants";
import MarkdownEditor from "./MarkdownEditor";
import { opened, SAMPLE_WORD_CLIPBOARD } from "./sampleDocument";
import type { DocumentDraft, MarkdownEditorProps } from "./MarkdownEditor";
import type { OpenedBlock } from "./blocks";
import { structureOf } from "./structure";

/** The parts of a short residual risk statement, numbered from *first*. */
function residualRisk(first = 0): OpenedBlock[] {
  return [
    opened(first, "## 5. Residual risk", { kind: "heading" }),
    opened(
      first + 1,
      "Fictional draft for interface testing. Assessment and clinical review are\nstill required for these example hazards:",
    ),
    opened(
      first + 2,
      "- **HAZ-003**, inaccurate readings from an unsuitable monitor\n- **HAZ-004**, patients unable to use the service",
      { kind: "list" },
    ),
  ];
}

/** One paragraph, as the server would send it. */
function paragraph(text: string): OpenedBlock[] {
  return [opened(0, text)];
}

/** The Markdown of every part the draft would write, joined as the file holds them. */
function written(draft: DocumentDraft | undefined): string {
  return (draft?.prepareSave() ?? [])
    .flatMap((entry) => ("text" in entry ? [entry.text] : []))
    .join("\n\n");
}

/** Every story's draft spy, so a play can read the drafts it was given. */
const onDraftChange = fn<(draft: DocumentDraft) => void>();

const meta: Meta<typeof MarkdownEditor> = {
  title: "Forms/Markdown editor",
  component: MarkdownEditor,
  parameters: { layout: "padded" },
  args: { label: "Residual risk statement", blocks: residualRisk(), onDraftChange },
  decorators: [
    (Story) => (
      <Stack>
        <Story />
        <StoryNote>
          Fictional editor demonstration. Editing text does not save evidence or record clinical
          approval.
        </StoryNote>
      </Stack>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof MarkdownEditor>;

export const Default: Story = {};

export const Empty: Story = { args: { blocks: [] } };

export const LinkedEvidence: Story = {
  args: {
    blocks: paragraph(
      "Read the [supplier evidence](https://blocked.example.test/evidence) before review.",
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const before = canvasElement.ownerDocument.location.href;
    await userEvent.click(canvas.getByRole("link", { name: "supplier evidence" }));
    await expect(canvasElement.ownerDocument.location.href).toBe(before);
    await expect(canvas.getByRole("textbox")).toHaveTextContent("supplier evidence");
  },
};

export const ReadOnly: Story = { args: { readOnly: true } };

/** A table, and the words over it, as a safety file's template has. */
function signOff(first = 0): OpenedBlock[] {
  return [
    opened(first, "## 6. Conclusion and sign-off", { kind: "heading" }),
    opened(first + 1, "To be completed by the Clinical Safety Officer at approval."),
    opened(
      first + 2,
      "|                           |                |\n| ------------------------- | -------------- |\n| Clinical Safety Officer   | Dr Anita Patel |\n| Professional registration | GMC 7654321    |",
      { kind: "table" },
    ),
  ];
}

export const TableAndNote: Story = {
  args: { label: "Clinical safety case report", blocks: signOff() },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("textbox", { name: "Clinical safety case report" }),
    ).toHaveAttribute("contenteditable", "true");
    await expect(canvas.getByRole("cell", { name: "Dr Anita Patel" })).toBeVisible();
  },
};

/**
 * A document longer than the screen: scroll down, and the toolbar stays
 * at the top while the editor is in view.
 */
export const LongDocument: Story = {
  args: {
    label: "Clinical safety case report",
    blocks: [
      ...Array.from({ length: 12 }, (_, index) => residualRisk(index * 3)).flat(),
      ...signOff(36),
    ],
  },
};

export const DarkMode: Story = { globals: { colorScheme: "dark" } };

export const TableAndNoteDarkMode: Story = {
  ...TableAndNote,
  globals: { colorScheme: "dark" },
};

function RevocationDemo(args: MarkdownEditorProps) {
  const [readOnly, setReadOnly] = useState(false);
  return (
    <Stack>
      <Button onClick={() => setReadOnly(true)}>Simulate read-only</Button>
      <MarkdownEditor {...args} readOnly={readOnly} />
    </Stack>
  );
}

// user-event's End-key model supports flat contenteditable text only. Use the
// browser's real selection API for ProseMirror's paragraph-based document.
function focusAtEnd(input: HTMLElement) {
  input.focus();
  const range = input.ownerDocument.createRange();
  range.selectNodeContents(input);
  range.collapse(false);
  const selection = input.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * Put the cursor at the end, then wait for the editor to read it: the
 * browser tells the editor about a moved cursor a moment later, and a
 * paste sent at once would land where the cursor was before.
 */
async function cursorAtEnd(input: HTMLElement) {
  focusAtEnd(input);
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

export const RetainedDraftAndRevocation: Story = {
  args: { label: "Evidence draft", blocks: paragraph("Opened narrative.") },
  render: (args) => <RevocationDemo {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "Evidence draft" });
    focusAtEnd(input);
    await userEvent.keyboard(" Retained edit.");
    await waitFor(() => expect(input).toHaveTextContent("Retained edit."));
    await waitFor(() =>
      expect(written(onDraftChange.mock.lastCall?.[0])).toContain("Retained edit."),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Simulate read-only" }));
    await waitFor(() => expect(input).toHaveAttribute("contenteditable", "false"));
    await expect(input).toHaveAttribute("aria-readonly", "true");
    await expect(canvas.queryByLabelText("Bold")).toBeNull();
    await expect(input).toHaveTextContent("Retained edit.");
    input.focus();
    await userEvent.keyboard(" altered after revocation");
    const clipboard = new DataTransfer();
    clipboard.setData("text/plain", " altered after revocation");
    input.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: clipboard,
        bubbles: true,
        cancelable: true,
      }),
    );
    await expect(input).not.toHaveTextContent("altered after revocation");
  },
};

/**
 * A paste of formatted content, through the allowlist: the bold text kept,
 * the image left out and named, and nothing loaded from the clipboard.
 */
export const SafeFormattedPaste: Story = {
  args: { label: "Evidence draft", blocks: paragraph("Draft.") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "Evidence draft" });
    await cursorAtEnd(input);
    const data = new DataTransfer();
    data.setData("text/plain", "Review the dose.");
    data.setData(
      "text/html",
      '<img src="https://blocked.example.test/scan.png"><b>Review</b> the dose.',
    );
    data.setData("vscode-editor-data", "untrusted metadata is not JSON");
    input.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
    );
    await waitFor(() => expect(input.querySelector("strong")).toHaveTextContent("Review"));
    await expect(canvasElement.querySelector("img,iframe")).toBeNull();
    await expect(canvas.getByRole("status")).toHaveTextContent("Left out: images");
    await waitFor(() =>
      expect(written(onDraftChange.mock.lastCall?.[0])).toMatch(
        /^Draft\.\*\*Review\*\* the dose\.\s*$/,
      ),
    );
  },
};

/**
 * A passage pasted from Word: its heading, bold and italic text, lists,
 * table and link kept, and the notice naming what was left out.
 */
export const WordPaste: Story = {
  args: { label: "Evidence draft", blocks: paragraph("Draft.") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "Evidence draft" });
    await cursorAtEnd(input);
    const data = new DataTransfer();
    data.setData("text/plain", "Hazard review");
    data.setData("text/html", SAMPLE_WORD_CLIPBOARD);
    input.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
    );
    await waitFor(() => expect(input.querySelector("table")).not.toBeNull());
    await expect(input.firstElementChild).toHaveTextContent(/^Draft\.$/);
    await expect(input.querySelector("h2")).toHaveTextContent("Hazard review");
    await expect(input.querySelectorAll("li")).toHaveLength(4);
    await expect(canvas.getByRole("status")).toHaveTextContent("Left out: styles and fonts.");
  },
};

/**
 * A paragraph whose source runs over two lines is drawn on one, as every
 * reader shows it. The line ending stays in the text, so it is written
 * back as it was.
 */
export const ParagraphWrittenOverTwoLines: Story = {
  args: { label: "Wrapped paragraph", blocks: paragraph("One line\nand the next.") },
  play: async ({ canvasElement }) => {
    const editor = await within(canvasElement).findByRole("textbox", {
      name: "Wrapped paragraph",
    });
    const ending = await waitFor(() => {
      const found = editor.querySelector("[data-source-line-ending]");
      if (!found) throw new Error("The line ending is not marked");

      return found;
    });
    const paragraph = editor.querySelector("p");
    if (!paragraph) throw new Error("The editor holds no paragraph");
    const whole = document.createRange();
    whole.selectNodeContents(paragraph);

    await expect(getComputedStyle(ending).whiteSpace).toBe("normal");
    await expect(
      new Set([...whole.getClientRects()].map((box) => Math.round(box.top))).size,
    ).toBe(1);
    await expect(paragraph.textContent).toBe("One line\nand the next.");
  },
};

/** A paragraph from a safety file whose site shows underline and strikethrough. */
function marked(text: string): OpenedBlock[] {
  return [{ ...opened(0, text), structure: structureOf(text, true) }];
}

/**
 * Select a word, wherever its formatting has put it, then wait for the
 * editor to read the selection, as `cursorAtEnd` does for the cursor.
 */
async function selectWord(input: HTMLElement, word: string) {
  const walker = input.ownerDocument.createTreeWalker(input, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();

  while (node && !node.textContent?.includes(word)) node = walker.nextNode();
  if (!node?.textContent) throw new Error(`"${word}" is not in the editor`);

  const start = node.textContent.indexOf(word);
  const range = input.ownerDocument.createRange();
  const selection = input.ownerDocument.getSelection();

  input.focus();
  range.setStart(node, start);
  range.setEnd(node, start + word.length);
  selection?.removeAllRanges();
  selection?.addRange(range);
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

/**
 * Press Ctrl and a letter, with Shift where asked, as the keyboard sends
 * it: with the letter's key code, which the editor's shortcuts read when
 * Shift changes the letter.
 */
async function pressControl(input: HTMLElement, letter: string, shift = false) {
  input.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: shift ? letter.toUpperCase() : letter,
      code: `Key${letter.toUpperCase()}`,
      keyCode: letter.toUpperCase().charCodeAt(0),
      ctrlKey: true,
      shiftKey: shift,
      bubbles: true,
      cancelable: true,
    }),
  );
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

/**
 * A safety file whose site shows underline and strikethrough: both drawn,
 * and the Underline and Strikethrough buttons after Bold and Italic, each
 * written as the site reads it.
 */
export const UnderlineAndStrikethrough: Story = {
  args: {
    label: "Evidence draft",
    blocks: marked("^^Checked^^ daily and ~~withdrawn~~ weekly."),
    marks: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByRole("textbox", { name: "Evidence draft" });

    await expect(input.querySelector("u")).toHaveTextContent("Checked");
    await expect(input.querySelector("s")).toHaveTextContent("withdrawn");

    await selectWord(input, "weekly");
    await userEvent.click(canvas.getByRole("button", { name: "Underline" }));
    await waitFor(() =>
      expect(written(onDraftChange.mock.lastCall?.[0])).toBe(
        "^^Checked^^ daily and ~~withdrawn~~ ^^weekly^^.",
      ),
    );

    await selectWord(input, "weekly");
    await pressControl(input, "s", true);
    await waitFor(() => expect(input.querySelector("u s, s u")).toHaveTextContent("weekly"));

    // Ctrl+U takes the underline off again, leaving the word struck.
    await selectWord(input, "weekly");
    await pressControl(input, "u");
    await waitFor(() =>
      expect(written(onDraftChange.mock.lastCall?.[0])).toBe(
        "^^Checked^^ daily and ~~withdrawn~~ ~~weekly~~.",
      ),
    );
  },
};

/**
 * A safety file whose site shows neither: no buttons, and Ctrl+U and
 * Ctrl+Shift+S make nothing, so nobody makes what the site shows as typed.
 */
export const NoUnderlineOrStrikethrough: Story = {
  args: { label: "Evidence draft", blocks: paragraph("Checked daily.") },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByRole("textbox", { name: "Evidence draft" });

    await expect(canvas.queryByRole("button", { name: "Underline" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Strikethrough" })).toBeNull();

    await selectWord(input, "daily");
    await pressControl(input, "u");
    await pressControl(input, "s", true);

    await expect(input.querySelector("u, s")).toBeNull();
  },
};

export const UnderlineAndStrikethroughDarkMode: Story = {
  ...UnderlineAndStrikethrough,
  globals: { colorScheme: "dark" },
};

export const WordPasteDarkMode: Story = { ...WordPaste, globals: { colorScheme: "dark" } };
