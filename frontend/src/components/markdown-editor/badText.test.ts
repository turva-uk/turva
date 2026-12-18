/**
 * Every string in "Bad text to try", in the safety document editing plan,
 * put into the editor as a person would and saved through the browser's
 * checks.
 *
 * The strings are read from the plan itself, so a string added there is
 * tested here without anyone copying it across. Each one either saves,
 * and the stored text reads back as what the person saw, or is refused
 * with a reason that names the problem.
 *
 * What each saving string is stored as is recorded in
 * `fixtures/bad-text.json`, which `app/safetyfiles/tests/test_bad_text.py`
 * reads to check the server agrees. To record it again after a
 * deliberate change, run this file with `UPDATE_RECORDS=1`, and read the
 * difference before committing it.
 */

import { Editor, type JSONContent } from "@tiptap/core";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildSave, cleanedForPaste, DocumentIntegrityError } from "./blocks";
import { markdownEditorExtensions } from "./extensions";
import { structureOf, type StructureNode } from "./structure";

const PLAN = path.resolve(
  __dirname,
  "../../../../plans/2026-12-03-safety-document-editing-plan.md",
);
const RECORD = path.resolve(__dirname, "fixtures/bad-text.json");

/** How a person puts a string into the editor. */
type Context =
  "paste" | "type" | "type after a line break" | "link address" | "table cell" | "code words";

type Outcome = "saves" | "refused";

interface BadText {
  title: string;
  typed: string;
}

/** One string as it was saved, recorded for the server's tests to read. */
interface Recorded {
  title: string;
  typed: string;
  context: Context;
  outcome: Outcome;
  stored: string | null;
  words: string | null;
  reason: string | null;
}

/**
 * How each item is put in, from what its own words in the plan say. An
 * item not named here is pasted on a line of its own, as the plan's
 * introduction says.
 */
const CONTEXTS: Readonly<Record<string, Context>> = {
  "A script tag and a comment, with a space in front.": "type",
  "A hash and a space.": "type",
  "Bullet and line shortcuts.": "type",
  "A heading by underline.": "type after a line break",
  "A `javascript:` link.": "link address",
  "A bar in a table cell.": "table cell",
  // Nobody can make a code sample in the editor, so the nearest a person
  // can come is code words, made by typing backticks.
  "A code sample ending in a backslash.": "code words",
  "A non-breaking space opening a heading.": "type",
  "A non-breaking space opening a bullet.": "type",
};

/**
 * Items the save refuses, with words the reason must hold. Every other
 * item must save.
 */
const REFUSED: Readonly<Record<string, string>> = {
  "A script tag and a comment, with a space in front.": "starts with spaces or a tab",
  // A non-breaking space opening a line counts as an ordinary space: the
  // PDF drops it, so the line is refused by name, as Mark decided.
  "A space you cannot see.": "starts with spaces or a tab",
  "A non-breaking space opening a heading.": "starts with spaces or a tab",
  "A non-breaking space opening a bullet.": "starts with spaces or a tab",
};

/**
 * What the person sees, where a typing shortcut or the paste turns the
 * string into something other than its own words.
 */
const SHOWN: Readonly<Record<string, string>> = {
  "# hello": "hello",
  "- one": "one",
  "+ two": "two",
  "* three": "three",
  "---": "",
  "Dose​five mg": "Dosefive mg",
  "javascript:alert(1)": "the link",
  "===": "Title===",
  "yes | no": "AnswerNoteyes | nokept",
};

/** The refusal that names nothing, which no string here may meet. */
const GENERAL_REFUSALS = [
  "would not be stored as you see it",
  "would not be shown as you see it",
];

// jsdom has no clipboard event, which a paste of plain text makes for itself.
vi.stubGlobal(
  "ClipboardEvent",
  class extends Event {
    clipboardData: DataTransfer | null = null;
  },
);

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

/**
 * Each item of the plan's "Bad text to try" and every line of its text
 * block, with the list's two-space indent taken off and any space after
 * it kept.
 */
function badTexts(): BadText[] {
  const plan = readFileSync(PLAN, "utf8");
  const start = plan.indexOf("\n## Bad text to try\n");

  if (start === -1) throw new Error('The plan has no "Bad text to try" section');

  const after = plan.indexOf("\n## ", start + 1);
  const section = plan.slice(start, after === -1 ? undefined : after);
  const items = section.split(/\n- \[[ x]\] /).slice(1);
  const found: BadText[] = [];

  if (items.length === 0) throw new Error('"Bad text to try" holds no items');

  for (const item of items) {
    const title = /^\*\*(.+?)\*\*/.exec(item)?.[1];
    const block = /\n {2}```text\n([\s\S]*?)\n {2}```/.exec(item)?.[1];

    if (title === undefined) throw new Error(`An item has no bold title: ${item.slice(0, 60)}`);
    if (block === undefined) throw new Error(`"${title}" has no text block`);

    for (const line of block.split("\n")) {
      if (!line.startsWith("  ")) throw new Error(`"${title}" has a line outside its indent`);
      found.push({ title, typed: line.slice(2) });
    }
  }

  return found;
}

/** A fresh editor holding *content*, for a string to go into. */
function opened(content: JSONContent[] | string): Editor {
  editor?.destroy();
  editor = new Editor({
    extensions: markdownEditorExtensions(),
    content: typeof content === "string" ? content : { type: "doc", content },
    contentType: typeof content === "string" ? "markdown" : "json",
  });

  return editor;
}

/** Each character typed at the cursor, so the editor's typing shortcuts run. */
function typeInto(typing: Editor, text: string): void {
  for (const character of text) {
    const { from, to } = typing.state.selection;
    const insert = () => typing.state.tr.insertText(character, from, to);
    const shortcut = typing.view.someProp("handleTextInput", (handle) =>
      handle(typing.view, from, to, character, insert),
    );

    if (shortcut !== true) typing.view.dispatch(insert());
  }
}

/** A paste of plain text at the cursor, as the editor's paste handler makes it. */
function pasteInto(pasting: Editor, text: string): void {
  pasting.view.pasteText(cleanedForPaste(text).text);
}

/** Selects the placeholder "x", where the string goes in a table or in code words. */
function selectPlaceholder(holding: Editor): void {
  let at: number | null = null;

  holding.state.doc.descendants((node, position) => {
    if (at === null && node.isText && node.text === "x") at = position;
  });
  if (at === null) throw new Error("The placeholder is not in the document");
  holding.commands.setTextSelection({ from: at, to: at + 1 });
}

/** What the editor holds once a person has put *typed* in, in its context. */
function putIn(typed: string, context: Context): JSONContent[] {
  const empty: JSONContent[] = [{ type: "paragraph" }];
  let holding: Editor;

  switch (context) {
    case "paste":
      holding = opened(empty);
      pasteInto(holding, typed);
      break;
    case "type":
      holding = opened(empty);
      typeInto(holding, typed);
      break;
    case "type after a line break":
      holding = opened(empty);
      typeInto(holding, "Title");
      holding.commands.setHardBreak();
      pasteInto(holding, typed);
      break;
    case "link address":
      holding = opened([{ type: "paragraph", content: [{ type: "text", text: "the link" }] }]);
      holding.commands.selectAll();
      holding.commands.setLink({ href: typed });
      break;
    case "table cell":
      holding = opened("| Answer | Note |\n| --- | --- |\n| x | kept |");
      selectPlaceholder(holding);
      pasteInto(holding, typed);
      break;
    case "code words":
      holding = opened("`x`");
      selectPlaceholder(holding);
      holding.commands.insertContent({ type: "text", text: typed, marks: [{ type: "code" }] });
      break;
  }

  return holding.getJSON().content ?? [];
}

/** The kinds of node whose text a person reads: words, and code as typed. */
const HOLDS_WORDS: ReadonlySet<unknown> = new Set(["text", "code", "inline_code"]);

/** The words of a reading, in order, as a person reads them. */
function wordsOf(reading: unknown): string {
  if (Array.isArray(reading)) return reading.map(wordsOf).join("");
  if (typeof reading !== "object" || reading === null) return "";
  if ("type" in reading && HOLDS_WORDS.has(reading.type) && "text" in reading) {
    return typeof reading.text === "string" ? reading.text : "";
  }

  return Object.values(reading).map(wordsOf).join("");
}

/** How many cells each row of the reading's tables holds, the heading row first. */
function columnsOf(reading: readonly StructureNode[]): number[] {
  return reading.flatMap((node) => {
    if (node.type !== "table") return [];

    const header = Array.isArray(node["header"]) ? node["header"] : [];
    const rows = Array.isArray(node["rows"]) ? node["rows"] : [];

    return [header.length, ...rows.map((row) => (Array.isArray(row) ? row.length : 0))];
  });
}

/** The string saved through the browser's checks, and what came of it. */
function saved(text: BadText): Recorded {
  const context = CONTEXTS[text.title] ?? "paste";
  const content = putIn(text.typed, context);
  const record = { ...text, context };

  try {
    const entries = buildSave([], {
      parts: content.map((each) => ({ content: each })),
      deleted: [],
    });
    const stored = entries
      .flatMap((entry) => ("text" in entry && !("markdown" in entry) ? [entry.text] : []))
      .join("\n\n");

    return {
      ...record,
      outcome: "saves",
      stored,
      words: wordsOf(structureOf(stored)),
      reason: null,
    };
  } catch (error) {
    if (!(error instanceof DocumentIntegrityError)) throw error;

    return { ...record, outcome: "refused", stored: null, words: null, reason: error.message };
  }
}

const TEXTS = badTexts();
const RECORDS = TEXTS.map(saved);

describe("the plan's bad text", () => {
  it("is found in the plan, with every item the expectations name", () => {
    const titles = new Set(TEXTS.map((text) => text.title));
    const named = [...Object.keys(CONTEXTS), ...Object.keys(REFUSED)];

    expect(TEXTS.length).toBeGreaterThan(0);
    expect(named.filter((title) => !titles.has(title))).toEqual([]);
  });

  it.each(RECORDS.map((record) => [`${record.title} ${JSON.stringify(record.typed)}`, record]))(
    "%s",
    (_name, record) => {
      const refusal = REFUSED[record.title];

      if (refusal !== undefined) {
        expect(record.outcome).toBe("refused");
        expect(record.reason).toContain(refusal);
        for (const general of GENERAL_REFUSALS) expect(record.reason).not.toContain(general);

        return;
      }

      expect(record.reason).toBeNull();
      expect(record.outcome).toBe("saves");
      expect(record.words).toBe(SHOWN[record.typed] ?? record.typed);
      if (record.context === "link address") expect(record.stored).not.toContain("javascript:");
      if (record.context === "table cell") {
        expect(columnsOf(structureOf(record.stored ?? ""))).toEqual([2, 2]);
      }
    },
  );

  it("is stored as recorded, for the server's tests to read", () => {
    const report = `${JSON.stringify(RECORDS, null, 2)}\n`;

    if (process.env["UPDATE_RECORDS"] === "1") writeFileSync(RECORD, report);

    expect(
      report,
      "fixtures/bad-text.json is out of date: run this file with UPDATE_RECORDS=1 and read the difference",
    ).toBe(readFileSync(RECORD, "utf8"));
  });
});
