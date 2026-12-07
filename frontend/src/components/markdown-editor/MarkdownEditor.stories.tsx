/**
 * MarkdownEditor Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { useState } from "react";
import { Button, Stack } from "@mantine/core";
import { StoryNote } from "@/stories/variants";
import MarkdownEditor from "./MarkdownEditor";
import { SAMPLE_WORD_CLIPBOARD } from "./sampleDocument";
import type { NarrativeEditorProps } from "./MarkdownEditor";

const TEXT = `## 5. Residual risk

Fictional draft for interface testing. Assessment and clinical review are
still required for these example hazards:

- **HAZ-003**, inaccurate readings from an unsuitable monitor
- **HAZ-004**, patients unable to use the service
`;

/** The editor holding a narrative, the form these stories show. */
function NarrativeMarkdownEditor(props: NarrativeEditorProps) {
  return <MarkdownEditor {...props} />;
}

const meta: Meta<typeof NarrativeMarkdownEditor> = {
  title: "Forms/Markdown editor",
  component: NarrativeMarkdownEditor,
  parameters: { layout: "padded" },
  args: { label: "Residual risk statement", value: TEXT, onChange: fn() },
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
type Story = StoryObj<typeof NarrativeMarkdownEditor>;

export const Default: Story = {};

export const Empty: Story = { args: { value: "" } };

export const LinkedEvidence: Story = {
  args: {
    value: "Read the [supplier evidence](https://blocked.example.test/evidence) before review.",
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

/** A table, and a note left as an HTML comment, as a safety file's template has. */
const SIGN_OFF = `## 6. Conclusion and sign-off

<!-- This section is completed by the Clinical Safety Officer at approval. -->

|                           |                |
| ------------------------- | -------------- |
| Clinical Safety Officer   | Dr Anita Patel |
| Professional registration | GMC 7654321    |
`;

export const TableAndNote: Story = {
  args: { label: "Clinical safety case report", value: SIGN_OFF },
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
    value: Array.from({ length: 12 }, () => TEXT).join("\n") + SIGN_OFF,
  },
};

export const DarkMode: Story = { globals: { colorScheme: "dark" } };

export const TableAndNoteDarkMode: Story = {
  ...TableAndNote,
  globals: { colorScheme: "dark" },
};

/**
 * A narrative the editor cannot keep exactly, here for an inline note and
 * an image, opens as one locked part: drawn as the hazard page draws it,
 * under Turva's note, and never as Markdown. Left alone, it saves unchanged.
 */
export const NarrativeLockedWhole: Story = {
  args: {
    label: "Evidence source",
    value: "Review <!-- >= --> 5 mg.\n\n![Reviewed diagram](evidence/diagram.png)",
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("This part is locked")).toBeVisible();
    await expect(canvas.queryByRole("textbox", { name: "Evidence source" })).toBeNull();
    await expect(
      canvasElement.querySelector("img,iframe,textarea,[contenteditable=true]"),
    ).toBeNull();
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

/**
 * The same narrative unlocked: the original above, read-only, naming what
 * the editor cannot show, and the editor's copy below, with the tick box.
 */
export const NarrativeUnlocked: Story = {
  args: NarrativeLockedWhole.args,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole("button", { name: "Unlock to edit" }));

    const dialog = await page.findByRole("dialog", { name: "Unlock this part?" });

    await expect(within(dialog).getByTestId("lost-words")).toHaveTextContent(
      "Reviewed, diagram",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Unlock and edit" }));
    await expect(
      await canvas.findByRole("textbox", { name: "Evidence source" }),
    ).toHaveAttribute("contenteditable", "true");
    await expect(canvas.getByRole("group", { name: "Original text" })).toBeVisible();
    await expect(
      canvas.getByRole("checkbox", { name: "I have checked this part" }),
    ).not.toBeChecked();
    await expect(args.onChange).toHaveBeenCalled();
    await expect(canvasElement.querySelector("img,iframe,textarea")).toBeNull();
  },
};

export const NarrativeLockedWholeDarkMode: Story = {
  ...NarrativeLockedWhole,
  globals: { colorScheme: "dark" },
};

export const NarrativeUnlockedDarkMode: Story = {
  ...NarrativeUnlocked,
  globals: { colorScheme: "dark" },
};

function RevocationDemo(args: NarrativeEditorProps) {
  const [value, setValue] = useState(args.value);
  const [readOnly, setReadOnly] = useState(false);
  return (
    <Stack>
      <Button onClick={() => setReadOnly(true)}>Simulate read-only</Button>
      <MarkdownEditor
        {...args}
        value={value}
        readOnly={readOnly}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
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
  args: { label: "Evidence draft", value: "Opened narrative." },
  render: (args) => <RevocationDemo {...args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("textbox", { name: "Evidence draft" });
    focusAtEnd(input);
    await userEvent.keyboard(" Retained edit.");
    await waitFor(() => expect(input).toHaveTextContent("Retained edit."));
    await waitFor(() =>
      expect(args.onChange).toHaveBeenLastCalledWith(expect.stringContaining("Retained edit.")),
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
  args: { label: "Evidence draft", value: "Draft. " },
  play: async ({ canvasElement, args }) => {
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
    await expect(args.onChange).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Draft\. \*\*Review\*\* the dose\.\s*$/),
    );
  },
};

/**
 * A passage pasted from Word: its heading, bold and italic text, lists,
 * table and link kept, and the notice naming what was left out.
 */
export const WordPaste: Story = {
  args: { label: "Evidence draft", value: "Draft." },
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
  args: { label: "Wrapped paragraph", value: "One line\nand the next." },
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

export const WordPasteDarkMode: Story = { ...WordPaste, globals: { colorScheme: "dark" } };
