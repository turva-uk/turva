/**
 * Every mix of the editor's formatting saves, and reads back as the person saw it.
 *
 * Found in the walk through on 21 December 2026: underline inside bold
 * words, underline and strikethrough on one word, and an underline across
 * bold and plain words were all refused. Each mixes formatting the editor
 * lets a person make, so each must save. These tests make paragraphs the
 * way a person does, by selecting words and pressing the buttons, with any
 * mix of bold, italic, underline, strikethrough, a link and code, over any
 * stretch of the words, overlapping or not, and by typing with formatting
 * switched on and off. The editor moves formatting to where Markdown can
 * store it as it is made, in `storableFormatting.ts`.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { Editor, type JSONContent } from "@tiptap/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { buildSave, classifyBlocks, shownStructure, type OpenedBlock } from "./blocks";
import { markdownEditorExtensions } from "./extensions";
import { settleFormatting } from "./storableFormatting";
import { normalised, structureOf, type StructureNode } from "./structure";

type Formatting = "bold" | "italic" | "underline" | "strike" | "link" | "code";

const WORDS = fc.constantFrom(
  "Walk-through",
  "check",
  "fictional",
  "dose",
  "5 mg",
  "Dr Patel",
  "safe,",
  "used.",
  "(review)",
  "sign-off",
);

/** A stretch of the paragraph's text, and the formatting put on it. */
interface Stretch {
  formatting: Formatting;
  from: number;
  length: number;
}

const STRETCH: fc.Arbitrary<Stretch> = fc.record({
  formatting: fc.constantFrom<Formatting>(
    "bold",
    "italic",
    "underline",
    "strike",
    "link",
    "code",
  ),
  from: fc.nat(),
  length: fc.integer({ min: 1, max: 40 }),
});

const PARAGRAPH = fc.record({
  words: fc.array(WORDS, { minLength: 1, maxLength: 8 }).map((words) => words.join(" ")),
  stretches: fc.array(STRETCH, { minLength: 1, maxLength: 6 }),
});

/** Make the paragraph as a person would: type it, then select and format. */
function made(words: string, stretches: Stretch[]): JSONContent {
  const editor = new Editor({
    extensions: markdownEditorExtensions({ marks: true }),
    content: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: words }] }],
    },
    contentType: "json",
  });

  for (const { formatting, from, length } of stretches) {
    const start = 1 + (from % words.length);
    const end = Math.min(start + length, words.length + 1);

    editor.commands.setTextSelection({ from: start, to: end });
    if (formatting === "link") {
      editor.commands.setLink({ href: "https://example.org/plan" });
    } else {
      editor.commands.setMark(formatting);
    }
  }

  const [content] = editor.getJSON().content ?? [];
  editor.destroy();

  return content ?? { type: "paragraph" };
}

/** One thing a person does while typing: type some words, or switch formatting on or off. */
type Keystrokes = { type: string } | { toggle: Exclude<Formatting, "link"> };

const KEYSTROKES: fc.Arbitrary<Keystrokes> = fc.oneof(
  fc
    .tuple(WORDS, fc.constantFrom("", " ", ", "))
    .map(([words, after]): Keystrokes => ({ type: words + after })),
  fc
    .constantFrom<Exclude<Formatting, "link">>("bold", "italic", "underline", "strike", "code")
    .map((toggle): Keystrokes => ({ toggle })),
);

/** Type a paragraph as a person does, switching formatting on and off, then leave it. */
function typed(keystrokes: Keystrokes[]): JSONContent {
  const editor = new Editor({
    extensions: markdownEditorExtensions({ marks: true }),
    content: { type: "doc", content: [{ type: "paragraph" }] },
    contentType: "json",
  });

  for (const each of keystrokes) {
    if ("type" in each) {
      editor.view.dispatch(editor.state.tr.insertText(each.type));
    } else {
      editor.commands.toggleMark(each.toggle);
    }
  }
  editor.view.dispatch(editor.state.tr.insertText("Done."));
  settleFormatting(editor);

  const [content] = editor.getJSON().content ?? [];
  editor.destroy();

  return content ?? { type: "paragraph" };
}

function opened(text: string): OpenedBlock {
  return {
    id: 0,
    kind: "paragraph",
    text,
    sha256: "0".repeat(64),
    structure: structureOf(text, true, false),
    editable: true,
  };
}

/** Save one changed paragraph, as the page would. */
function saved(content: JSONContent): string {
  const classified = classifyBlocks([opened("One.")], true, false);
  const [entry] = buildSave(classified, {
    parts: [{ id: 0, content }],
    marks: true,
    callouts: false,
  });

  if (!entry || !("text" in entry)) throw new Error("Nothing was written");

  return entry.text;
}

describe("a paragraph with any mix of formatting", () => {
  it("saves, and reads back as it was shown", () => {
    fc.assert(
      fc.property(PARAGRAPH, ({ words, stretches }) => {
        const content = made(words, stretches);
        const text = saved(content);

        expect(normalised(structureOf(text, true, false))).toEqual(
          normalised(shownStructure([content])),
        );
      }),
      { numRuns: 500 },
    );
  }, 120_000);

  it("saves as shown when typed with formatting switched on and off", () => {
    fc.assert(
      fc.property(fc.array(KEYSTROKES, { minLength: 1, maxLength: 16 }), (keystrokes) => {
        const content = typed(keystrokes);
        const text = saved(content);

        expect(normalised(structureOf(text, true, false))).toEqual(
          normalised(shownStructure([content])),
        );
      }),
      { numRuns: 500 },
    );
  }, 120_000);

  it("opens again as the same formatting", () => {
    fc.assert(
      fc.property(PARAGRAPH, ({ words, stretches }) => {
        const content = made(words, stretches);
        const text = saved(content);
        const editor = new Editor({
          extensions: markdownEditorExtensions({ marks: true }),
          content: text,
          contentType: "markdown",
        });
        const reopened = editor.getJSON().content ?? [];
        editor.destroy();

        expect(normalised(shownStructure(reopened))).toEqual(
          normalised(shownStructure([content])),
        );
      }),
      { numRuns: 200 },
    );
  }, 120_000);
});

/** A saved mix, and what the person saw, for the server to read the same. */
interface FormattingRecord {
  text: string;
  shown: StructureNode[];
}

const RECORD = path.resolve(__dirname, "fixtures", "formatting.json");

function recordOf(content: JSONContent): FormattingRecord {
  return { text: saved(content), shown: normalised(shownStructure([content])) };
}

describe("the record of saved mixes", () => {
  it("is current", () => {
    // `app/safetyfiles/tests/test_document_save_checks.py` saves each of
    // these on the server, so the server is held to read every one as the
    // person saw it. Rewrite it with `UPDATE_RECORDS=1`, and read the
    // difference first.
    const records = [
      ...fc
        .sample(PARAGRAPH, { seed: 20261221, numRuns: 150 })
        .map(({ words, stretches }) => recordOf(made(words, stretches))),
      ...fc
        .sample(fc.array(KEYSTROKES, { minLength: 1, maxLength: 16 }), {
          seed: 20261222,
          numRuns: 50,
        })
        .map((keystrokes) => recordOf(typed(keystrokes))),
    ];
    const written = `[\n${records.map((record) => JSON.stringify(record)).join(",\n")}\n]\n`;

    if (process.env["UPDATE_RECORDS"] === "1") writeFileSync(RECORD, written);

    expect(written).toBe(readFileSync(RECORD, "utf8"));
  }, 120_000);
});
