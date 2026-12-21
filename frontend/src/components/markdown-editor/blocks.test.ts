/**
 * The browser's checks on a document edited block by block.
 *
 * Every block here is one the server recorded for a corpus file, with
 * `open_blocks()`, so these tests classify and save what the server
 * really sends. `app/safetyfiles/tests/test_editor_corpus.py` fails when
 * a record is out of date.
 */

import { Editor, type JSONContent } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import fc from "fast-check";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildSave,
  classifyBlocks,
  classifyField,
  cleanedForPaste,
  DocumentIntegrityError,
  INVISIBLE_CHARACTERS,
  invisibleNotice,
  lostWords,
  shownStructure,
  UncheckedPartsError,
  unlockedContent,
  unlockedMarkdown,
  type ClassifiedBlock,
  type EditedPart,
  type OpenedBlock,
  type SaveEntry,
} from "./blocks";
import { markdownEditorExtensions } from "./extensions";
import { generatedDocument, paragraph } from "./generatedDocuments";
import { normalised, sameReading, structureOf } from "./structure";

/** The library's escape for words, which it keeps private. */
interface WordEscape {
  escapeMarkdownSyntax: (text: string) => string;
}

function hasWordEscape(manager: unknown): manager is WordEscape {
  return (
    typeof manager === "object" &&
    manager !== null &&
    "escapeMarkdownSyntax" in manager &&
    typeof manager.escapeMarkdownSyntax === "function"
  );
}

const CORPUS = path.resolve(__dirname, "fixtures");
const FOLDERS = ["samples", "templates", "demo"];

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

function samples(): string[] {
  return FOLDERS.flatMap((folder) =>
    readdirSync(path.join(CORPUS, folder))
      .filter((name) => name.endsWith(".md"))
      .map((name) => `${folder}/${name.slice(0, -".md".length)}`)
      .sort(),
  );
}

/** The blocks the server recorded for a corpus file. */
function blocksOf(sample: string): OpenedBlock[] {
  const recorded: unknown = JSON.parse(
    readFileSync(path.join(CORPUS, `${sample}.blocks.json`), "utf8"),
  );

  if (!Array.isArray(recorded))
    throw new Error(`${sample}.blocks.json is not a list of blocks`);

  return recorded as OpenedBlock[];
}

function opened(sample: string): ClassifiedBlock[] {
  return classifyBlocks(blocksOf(sample));
}

/** What the editor holds straight after a document opens: every block, untouched. */
function untouched(blocks: ClassifiedBlock[]): EditedPart[] {
  return blocks.map((each) =>
    each.content ? { id: each.block.id, content: each.content } : { id: each.block.id },
  );
}

/** A block by hand, for a case no corpus file holds. The server is taken to agree with the browser. */
function block(text: string, overrides: Partial<OpenedBlock> = {}): OpenedBlock {
  return {
    id: 0,
    kind: "paragraph",
    text,
    sha256: `hash of ${text}`,
    structure: structureOf(text),
    editable: true,
    ...overrides,
  };
}

/** What a fresh editor writes for a text: an independent check on a verdict. */
function throughTheEditor(source: string): string {
  editor?.destroy();
  editor = new Editor({
    extensions: markdownEditorExtensions(),
    content: source,
    contentType: "markdown",
  });

  return editor.getMarkdown();
}

/** The editor's node with one piece of its text replaced, as typing would leave it. */
function withText(node: JSONContent, from: string, to: string): JSONContent {
  const changed = JSON.stringify(node).replace(JSON.stringify(from).slice(1, -1), to);

  if (changed === JSON.stringify(node)) throw new Error(`"${from}" is not in the block`);

  return JSON.parse(changed) as JSONContent;
}

function keptIds(entries: SaveEntry[]): number[] {
  return entries.flatMap((entry) => ("kept" in entry ? [entry.kept] : []));
}

/** A changed block the person saw formatted, written out with what they saw. */
type WrittenEntry = Exclude<Extract<SaveEntry, { text: string }>, { markdown: true }>;

/** Every written entry: one sent as stored text fails the test, since none of these expect one. */
function written(entries: SaveEntry[]): WrittenEntry[] {
  return entries.filter((entry): entry is WrittenEntry => {
    if ("markdown" in entry) throw new Error("A part was sent as Markdown");

    return "text" in entry;
  });
}

/** A line of words, a line break, then equals signs: a heading to the editor's reader. */
/**
 * A box inside a box. The editor allows it, but the file's readers do not
 * read it back as two boxes, and Turva has no cause to name.
 */
const BOX_IN_A_BOX: JSONContent = {
  type: "callout",
  attrs: { kind: "note", title: "", collapsible: false, open: false },
  content: [
    {
      type: "callout",
      attrs: { kind: "note", title: "", collapsible: false, open: false },
      content: [paragraph("Check the dose.")],
    },
  ],
};

function refusal(build: () => unknown): DocumentIntegrityError {
  try {
    build();
  } catch (error) {
    if (error instanceof DocumentIntegrityError) return error;
    throw error;
  }
  throw new Error("The save was not refused");
}

describe("classifyBlocks", () => {
  it.each(samples())("never unlocks a block the server locked in %s", (sample) => {
    for (const each of opened(sample)) {
      if (!each.block.editable) {
        expect(each.editable).toBe(false);
        expect(each.reason).toBe("the server locked it");
        expect(each.content).toBeNull();
      }
    }
  });

  it.each(samples())("changes no byte of %s", (sample) => {
    const blocks = blocksOf(sample);
    const before = JSON.stringify(blocks);
    const classified = classifyBlocks(blocks);

    expect(JSON.stringify(blocks)).toBe(before);
    expect(classified.map((each) => each.block)).toEqual(blocks);
  });

  it.each(samples())("opens a block of %s only where a fresh editor proves it", (sample) => {
    // An independent check on every verdict of "editable": read by a
    // separate editor and written out, the block still reads as the
    // server recorded it, and a second writing changes nothing.
    for (const each of opened(sample)) {
      if (!each.editable) continue;

      const first = throughTheEditor(each.block.text);

      expect(sameReading(structureOf(each.block.text), each.block.structure)).toBe(true);
      expect(sameReading(structureOf(first), each.block.structure)).toBe(true);
      expect(throughTheEditor(first)).toBe(first);
      expect(each.reason).toBeNull();
      expect(each.content).not.toBeNull();
    }
  });

  it("opens every block of a new safety file made from details typed with marks", () => {
    // Creating a safety file writes the name, organisation and intended use
    // as words, so a typed `*`, `|`, `<div>` or leading `#` opens as text
    // the editor can change, and never locks the overview's first lines.
    const locked = opened("samples/typed-details").filter((each) => !each.editable);

    expect(locked.map((each) => [each.block.id, each.reason])).toEqual([]);
  });

  it.each([
    ["content tabs", "samples/content-tabs", "tabs"],
    ["a footnote's text", "samples/footnote", "definition"],
    ["an abbreviation's meaning", "samples/abbreviation", "definition"],
  ])("locks %s", (_what, sample, kind) => {
    const found = opened(sample).filter((each) => each.block.kind === kind);

    expect(found.length).toBeGreaterThan(0);
    expect(found.every((each) => !each.editable)).toBe(true);
  });

  it.each([
    ["a callout", "samples/callout", "admonition"],
    ["a collapsible callout", "samples/collapsible-callout", "details"],
  ])("opens %s as a callout the person edits", (_what, sample, kind) => {
    const [found] = opened(sample).filter((each) => each.block.kind === kind);

    expect(found?.editable).toBe(true);
    expect(found?.content?.type).toBe("callout");
    expect(found?.content?.attrs).toMatchObject({
      kind: sample === "samples/callout" ? "note" : "warning",
      collapsible: kind === "details",
    });
  });

  it.each([
    ["formatting in its title", '!!! note "*Check* the dose"\n    Before every clinic.'],
    ["a body indented with a tab", '!!! note "Check"\n\tBefore every clinic.'],
    ["no body", '!!! note "Check"'],
  ])("locks a callout with %s, which it would have to show as marks", (_what, text) => {
    // The server's reading, by hand: a callout the site shows as one.
    const structure = [
      {
        type: "admonition",
        kind: "note",
        collapsible: false,
        open: false,
        title: [{ type: "text", text: "Check" }],
        children: [
          { type: "paragraph", children: [{ type: "text", text: "Before every clinic." }] },
        ],
      },
    ];
    const [verdict] = classifyBlocks([block(text, { kind: "admonition", structure })]);

    expect(verdict?.editable).toBe(false);
  });

  it("locks a heading and a paragraph that carry an attribute list", () => {
    const [heading, classed, plain] = opened("samples/attribute-list");

    expect(heading?.editable).toBe(false);
    expect(classed?.editable).toBe(false);
    expect(plain?.editable).toBe(true);
  });

  it("locks the paragraph that points at a footnote, and at an abbreviation", () => {
    expect(opened("samples/footnote").every((each) => !each.editable)).toBe(true);
    expect(opened("samples/abbreviation")[0]?.editable).toBe(false);
  });

  it("locks a list nested by two spaces, which the server alone cannot", () => {
    // Both of the file's readers show it flat, so the server calls it
    // editable. The editor would show it nested: only the browser can tell.
    const [list] = opened("samples/list-nested-by-two-spaces");

    expect(list?.block.editable).toBe(true);
    expect(list?.editable).toBe(false);
    expect(list?.reason).toBe("the two dialects read it differently");
  });

  it("locks a numbered list that starts above one", () => {
    const [list] = opened("samples/list-starting-above-one");

    expect(list?.editable).toBe(false);
    expect(list?.reason).toBe("the two dialects read it differently");
  });

  it("locks a task list", () => {
    expect(opened("samples/task-list").every((each) => !each.editable)).toBe(true);
  });

  it("would open text that is strong and emphasised at once, whichever way round it nests", () => {
    // The two dialects nest *** opposite ways round, which nobody can see.
    // The server still locks the sample, because it compares its two
    // readers tree for tree until Phase 6 gives it this normal form.
    const [recorded] = blocksOf("samples/strong-and-emphasis-together");

    if (!recorded) throw new Error("The sample has no blocks");

    expect(recorded.editable).toBe(false);
    expect(
      classifyBlocks([{ ...recorded, editable: true }]).map((each) => each.editable),
    ).toEqual([true]);
  });

  describe("the editor's known faults", () => {
    it.each([
      ["an underscore inside a word", "samples/underscore-in-a-word"],
      ["an ampersand", "samples/ampersand"],
      ["a comment", "samples/template-comment"],
    ])("opens %s, which comes through reading the same", (_what, sample) => {
      expect(opened(sample).every((each) => each.editable)).toBe(true);
    });

    it("opens an escaped hash, which the editor writes back escaped", () => {
      const [escaped] = opened("samples/escaped-hash");

      expect(escaped?.editable).toBe(true);
    });

    it("locks text that looks like a tag, which the editor would drop", () => {
      expect(opened("samples/text-like-a-tag").map((each) => each.editable)).toEqual([false]);
    });

    it("locks text that looks like a tag even if the server did not", () => {
      const [tag] = classifyBlocks([block("Restart <pod-name> now.")]);

      expect(tag?.editable).toBe(false);
    });
  });

  it("opens bold text with a line break in it", () => {
    // A line break is not bold or plain: nobody can see formatting on it.
    expect(classifyBlocks([block("**One  \nTwo**")]).map((each) => each.reason)).toEqual([
      null,
    ]);
  });

  it("locks a list whose item holds a code sample, which the editor would drop", () => {
    const [list] = classifyBlocks([block("1. One\n\n    ```\n    code\n    ```\n\n2. Two")]);

    expect(list?.editable).toBe(false);
    expect(list?.reason).toBe("the editor shows it differently");
  });

  it("locks a block whose text would change again on every save", () => {
    const [growing] = classifyBlocks([block("- Parent\n          - not a nested item")]);

    expect(growing?.editable).toBe(false);
    expect(growing?.reason).toBe("the editor's writing of it does not settle");
  });

  it("locks a block the editor would show as more than one part", () => {
    const [split] = classifyBlocks([block("One.\n\n\n\nTwo.")]);

    expect(split?.editable).toBe(false);
    expect(split?.reason).toBe("the editor shows it differently");
  });

  it("locks a block the server read differently from the editor", () => {
    const [different] = classifyBlocks([
      block("Take 5 mg daily.", { structure: structureOf("Take 50 mg daily.") }),
    ]);

    expect(different?.editable).toBe(false);
    expect(different?.reason).toBe("the two dialects read it differently");
  });

  it("locks a block it cannot read, and never guesses", () => {
    const [deep] = classifyBlocks([block("Text.", { text: `${"> ".repeat(60)}Deep.` })]);

    expect(deep?.editable).toBe(false);
    expect(deep?.reason).toBe("it could not be read");
  });

  it("never reads an image or raw HTML into the editor", () => {
    const blocks = classifyBlocks([
      block("![a chart](https://example.org/chart.png)"),
      block('<div onclick="x()">Inside.</div>', { id: 1 }),
    ]);

    expect(blocks.map((each) => each.editable)).toEqual([false, false]);
    expect(document.querySelector("img, [onclick]")).toBeNull();
  });
});

describe("shownStructure", () => {
  it.each(samples())(
    "reads the editor's own document of %s as the server read it",
    (sample) => {
      for (const each of opened(sample)) {
        if (!each.content) continue;

        expect(sameReading(shownStructure([each.content]), each.block.structure)).toBe(true);
      }
    },
  );

  it("never shows formatting with no plain form as ordinary text", () => {
    const struck = shownStructure([
      {
        type: "paragraph",
        content: [{ type: "text", text: "Approved", marks: [{ type: "strike" }] }],
      },
    ]);

    expect(sameReading(struck, structureOf("Approved"))).toBe(false);
  });
});

describe("buildSave", () => {
  it.each(samples())("sends only kept entries when nothing in %s was changed", (sample) => {
    const blocks = opened(sample);
    const entries = buildSave(blocks, { parts: untouched(blocks) });

    expect(keptIds(entries)).toEqual(blocks.map((each) => each.block.id));
    expect(written(entries)).toEqual([]);

    entries.forEach((entry, index) => {
      const each = blocks[index];

      expect(entry).toMatchObject({ kept: each?.block.id, hash: each?.block.sha256 });
      // A formatted block says what the editor showed. A locked one cannot.
      expect("structure" in entry).toBe(each?.editable);
    });
  });

  it.each([
    ["callout", "Before every clinic.", "Before every ward round."],
    ["collapsible-callout", "Hidden until it is opened.", "Shown once it is opened."],
  ])(
    "sends a changed %s as a callout, with its type and title as they were",
    (sample, from, to) => {
      const blocks = opened(`samples/${sample}`);
      const parts = untouched(blocks).map((part) =>
        "content" in part && part.content?.type === "callout"
          ? { ...part, content: withText(part.content, from, to) }
          : part,
      );
      const entries = buildSave(blocks, { parts });
      const [changed] = written(entries);
      const original = blocks[1]?.block.text ?? "";

      expect(keptIds(entries)).toEqual([0, 2]);
      expect(changed?.text).toBe(original.replace(from, to));
      expect(changed?.structure).toEqual(normalised(structureOf(original.replace(from, to))));
      expect(changed?.structure[0]?.type).toBe("admonition");
    },
  );

  it("refuses a changed callout whose body would read differently on the site", () => {
    const blocks = opened("samples/callout");
    // A list numbered from 3: the browser reads it so, and the site from 1.
    const fromThree: JSONContent = {
      type: "orderedList",
      attrs: { start: 3 },
      content: [{ type: "listItem", content: [paragraph("Three.")] }],
    };
    const parts = untouched(blocks).map((part) =>
      "content" in part && part.content?.type === "callout"
        ? { ...part, content: { ...part.content, content: [fromThree] } }
        : part,
    );

    const refused = refusal(() => buildSave(blocks, { parts }));

    // No plain cause to name, so the line is quoted and the alert's general
    // advice follows it.
    expect(refused.message).toBe(
      "Nothing was saved. The line \u201cThree.\u201d would not be shown everywhere as you see it.",
    );
    expect(refused.saysWhatToDo).toBe(false);
  });

  it("sends one changed block when one word changes", () => {
    const blocks = opened("templates/index");
    const target = blocks.find(
      (each) => each.content?.type === "paragraph" && each.block.text.includes("safety"),
    );

    if (!target?.content) throw new Error("The template has no paragraph to change");

    const parts = untouched(blocks).map((part) =>
      "id" in part && part.id === target.block.id
        ? { id: part.id, content: withText(target.content!, "safety", "SAFETY-CHANGED") }
        : part,
    );
    const entries = buildSave(blocks, { parts });
    const [changed] = written(entries);

    expect(written(entries)).toHaveLength(1);
    expect(changed?.text).toContain("SAFETY-CHANGED");
    expect(sameReading(structureOf(changed?.text ?? ""), changed?.structure ?? [])).toBe(true);
    expect(keptIds(entries)).toEqual(
      blocks.map((each) => each.block.id).filter((id) => id !== target.block.id),
    );
  });

  it("keeps a table's rows, columns and alignment when one cell changes", () => {
    const blocks = opened("samples/table-with-alignment");
    const table = blocks.find((each) => each.content?.type === "table");

    if (!table?.content) throw new Error("The sample has no editable table");

    const before = table.block.structure[0];
    const parts = untouched(blocks).map((part) =>
      "id" in part && part.id === table.block.id
        ? { id: part.id, content: withText(table.content!, "Dr B. Example", "Dr C. Example") }
        : part,
    );
    const [changed] = written(buildSave(blocks, { parts }));
    const after = changed?.structure[0];

    expect(changed?.text).toContain("Dr C. Example");
    expect(changed?.text).not.toContain("Dr B. Example");
    expect(after?.["align"]).toEqual(before?.["align"]);
    expect(after?.["header"]).toHaveLength((before?.["header"] as unknown[]).length);
    expect(after?.["rows"]).toHaveLength((before?.["rows"] as unknown[]).length);
  });

  it("keeps a template comment's exact body", () => {
    const blocks = opened("samples/template-comment");
    const comments = buildSave(blocks, { parts: untouched(blocks) }).flatMap((entry) =>
      "kept" in entry ? (entry.structure ?? []).filter((node) => node.type === "comment") : [],
    );
    const stored = blocks.flatMap((each) =>
      each.block.structure.filter((node) => node.type === "comment"),
    );

    expect(comments.length).toBeGreaterThan(0);
    expect(comments.map((node) => node["text"])).toEqual(stored.map((node) => node["text"]));
  });

  it("removes only one entry when a block is deleted", () => {
    const blocks = opened("templates/index");
    const gone = blocks.find((each) => each.editable);

    if (!gone) throw new Error("The template has no editable block");

    const parts = untouched(blocks).filter(
      (part) => !("id" in part && part.id === gone.block.id),
    );
    const entries = buildSave(blocks, { parts });

    expect(written(entries)).toEqual([]);
    expect(keptIds(entries)).toEqual(
      blocks.map((each) => each.block.id).filter((id) => id !== gone.block.id),
    );
  });

  it("sends a new block with its text and what the person sees", () => {
    const blocks = opened("samples/paragraphs");
    const added = paragraph("A new paragraph about the dose.");
    const entries = buildSave(blocks, { parts: [...untouched(blocks), { content: added }] });

    expect(written(entries)).toEqual([
      {
        text: "A new paragraph about the dose.",
        structure: [
          {
            type: "paragraph",
            children: [{ type: "text", text: "A new paragraph about the dose.", marks: [] }],
          },
        ],
      },
    ]);
  });

  it("stores nothing for an empty paragraph, which is spacing", () => {
    const blocks = opened("samples/paragraphs");
    const entries = buildSave(blocks, {
      parts: [...untouched(blocks), { content: { type: "paragraph" } }],
    });

    expect(written(entries)).toEqual([]);
    expect(keptIds(entries)).toHaveLength(blocks.length);
  });

  it("sends a formatted block that was moved as a changed block", () => {
    const blocks = opened("samples/paragraphs");
    const [first, ...rest] = untouched(blocks);

    if (!first) throw new Error("The sample has no blocks");

    const entries = buildSave(blocks, { parts: [...rest, first] });

    expect(keptIds(entries)).toEqual(blocks.slice(1).map((each) => each.block.id));
    expect(written(entries)).toHaveLength(1);
    expect(entries.at(-1)).toHaveProperty("text");
  });

  it("sends the second copy of a formatted block as a changed block", () => {
    const blocks = opened("samples/paragraphs");
    const parts = untouched(blocks);
    const [first] = parts;

    if (!first) throw new Error("The sample has no blocks");

    const entries = buildSave(blocks, { parts: [first, ...parts] });

    expect(keptIds(entries)).toEqual(blocks.map((each) => each.block.id));
    expect(written(entries)).toHaveLength(1);
  });

  describe("refuses, and sends nothing", () => {
    const callout = (): ClassifiedBlock[] => opened("samples/content-tabs");
    const lockedId = (blocks: ClassifiedBlock[]): number => {
      const found = blocks.find((each) => !each.editable);

      if (!found) throw new Error("The sample has no locked block");

      return found.block.id;
    };

    it("when a locked block was changed", () => {
      const blocks = callout();
      const id = lockedId(blocks);
      const parts = untouched(blocks).map((part) =>
        "id" in part && part.id === id ? { id, content: paragraph("Rewritten.") } : part,
      );
      const error = refusal(() => buildSave(blocks, { parts }));

      expect(error.message).toMatch(/^Nothing was saved\./);
      expect(error.blocks).toEqual([id]);
    });

    it("when a locked block has gone missing without being deleted", () => {
      const blocks = callout();
      const id = lockedId(blocks);
      const parts = untouched(blocks).filter((part) => !("id" in part && part.id === id));

      expect(refusal(() => buildSave(blocks, { parts })).blocks).toEqual([id]);
    });

    it("but not when the person deleted the locked block on purpose", () => {
      const blocks = callout();
      const id = lockedId(blocks);
      const parts = untouched(blocks).filter((part) => !("id" in part && part.id === id));
      const entries = buildSave(blocks, { parts, deleted: [id] });

      expect(keptIds(entries)).toEqual(
        blocks.map((each) => each.block.id).filter((each) => each !== id),
      );
    });

    it("when a locked block is marked deleted but is still there", () => {
      const blocks = callout();
      const id = lockedId(blocks);

      expect(
        refusal(() => buildSave(blocks, { parts: untouched(blocks), deleted: [id] })).blocks,
      ).toEqual([id]);
    });

    it("when a locked block was moved", () => {
      const blocks = callout();
      const id = lockedId(blocks);
      const parts = untouched(blocks);
      const moved = [...parts.filter((part) => !("id" in part && part.id === id)), { id }];

      expect(refusal(() => buildSave(blocks, { parts: moved })).blocks).toEqual([id]);
    });

    it("when a locked block was copied", () => {
      const blocks = callout();
      const id = lockedId(blocks);

      expect(
        refusal(() => buildSave(blocks, { parts: [...untouched(blocks), { id }] })).blocks,
      ).toEqual([id]);
    });

    it("when a part names a block the document did not open with", () => {
      const blocks = opened("samples/paragraphs");

      expect(
        refusal(() => buildSave(blocks, { parts: [...untouched(blocks), { id: 999 }] })).blocks,
      ).toEqual([999]);
    });

    it("when a formatted block arrives with no content", () => {
      const blocks = opened("samples/paragraphs");
      const [first] = blocks;

      if (!first) throw new Error("The sample has no blocks");

      expect(
        refusal(() => buildSave(blocks, { parts: [{ id: first.block.id }] })).blocks,
      ).toEqual([first.block.id]);
    });

    it("when a changed block would read back as something else", () => {
      const blocks = opened("samples/paragraphs");
      const parts = [...untouched(blocks), { content: BOX_IN_A_BOX }];

      expect(refusal(() => buildSave(blocks, { parts })).message).toContain(
        "would not be stored as you see it",
      );
    });

    it("when a list holds an empty bullet, and says what to do", () => {
      const blocks = opened("samples/paragraphs");
      const list: JSONContent = {
        type: "bulletList",
        content: [
          { type: "listItem", content: [paragraph("One")] },
          { type: "listItem", content: [{ type: "paragraph" }] },
        ],
      };

      expect(
        refusal(() => buildSave(blocks, { parts: [...untouched(blocks), { content: list }] }))
          .message,
      ).toContain("Type in the bullet or remove it");
    });

    it("says, for a refusal that tells the person what to do, that no other advice is needed", () => {
      const blocks = opened("samples/paragraphs");
      const emptyBullet: JSONContent = {
        type: "bulletList",
        content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
      };
      const refusedFor = (content: JSONContent) =>
        refusal(() => buildSave(blocks, { parts: [...untouched(blocks), { content }] }));

      expect(refusedFor(emptyBullet).saysWhatToDo).toBe(true);
      expect(refusedFor(paragraph("  Indented.")).saysWhatToDo).toBe(true);
      // A refusal that cannot say what to change leaves the advice to the alert.
      expect(refusedFor(BOX_IN_A_BOX).saysWhatToDo).toBe(false);
    });

    describe("when a line would show differently outside the editor, naming the line and why", () => {
      function refusedFor(content: JSONContent): DocumentIntegrityError {
        const blocks = opened("samples/paragraphs");

        return refusal(() => buildSave(blocks, { parts: [...untouched(blocks), { content }] }));
      }

      it.each([
        [
          "a footnote",
          "See note[^1] here",
          "The line \u201cSee note[^1] here\u201d holds \u201c[^\u201d, which can be read as a footnote, and Turva cannot check a footnote changed here. Remove the ^, or put back the original text.",
        ],
      ])("names %s, and says what to do instead of the general advice", (_name, text, says) => {
        const refused = refusedFor(paragraph(text));

        expect(refused.message).toBe(`Nothing was saved. ${says}`);
        expect(refused.saysWhatToDo).toBe(true);
      });

      it("names a character escaped as only the editor's reader allows, should a later library do so", () => {
        const manager: unknown = MarkdownManager.prototype;

        if (!hasWordEscape(manager)) throw new Error("The library's escape for words has gone");

        const library = manager.escapeMarkdownSyntax;
        const escapes = vi.spyOn(manager, "escapeMarkdownSyntax").mockImplementation(function (
          this: unknown,
          text: string,
        ) {
          return library.call(this, text).replace(/=/g, "\\=");
        });

        try {
          const refused = refusedFor(paragraph("Dose = 5 mg"));

          expect(refused.message).toBe(
            "Nothing was saved. The line \u201cDose = 5 mg\u201d holds \u201c=\u201d, which Turva cannot store as you see it. Remove it, or put back the original text.",
          );
          expect(refused.saysWhatToDo).toBe(true);
        } finally {
          escapes.mockRestore();
        }
      });

      it("quotes a line holding a tilde as typed, not as the reference it is stored as", () => {
        expect(refusedFor(paragraph("Room 7~8, see [^1]")).message).toContain(
          "The line \u201cRoom 7~8, see [^1]\u201d",
        );
      });

      it("quotes the line as typed: no escapes, and no bullet in front", () => {
        const list: JSONContent = {
          type: "bulletList",
          content: [{ type: "listItem", content: [paragraph("Fish_and_chips [^1]")] }],
        };

        expect(refusedFor(list).message).toContain("The line \u201cFish_and_chips [^1]\u201d");
      });

      it("quotes the start of a part it cannot pin to a line, and keeps the general advice", () => {
        const refused = refusedFor(BOX_IN_A_BOX);

        expect(refused.message).toBe(
          "Nothing was saved. The part starting \u201cCheck the dose.\u201d would not be stored as you see it.",
        );
        expect(refused.saysWhatToDo).toBe(false);
      });

      it.each([
        ["a number and a bracket", "1) Check the NHS number", "1\\) Check the NHS number"],
        ["a number and a full stop", "2026. A year to plan for", "2026\\. A year to plan for"],
        ["a hash", "#1 priority is the alert", "\\#1 priority is the alert"],
        ["a dash and a space", "- not a bullet", "\\- not a bullet"],
        ["a plus and a space", "+ not a bullet", "\\+ not a bullet"],
        ["three dashes", "---", "\\---"],
        ["three question marks", "??? Help me", "&#63;?? Help me"],
        ["three exclamation marks", "!!! Stop", "&#33;!! Stop"],
        ["equals signs", "===", "&#61;=="],
      ])("saves a line that starts with %s as typed, escaped", (_name, typed, stored) => {
        const blocks = opened("samples/paragraphs");
        const saved = buildSave(blocks, {
          parts: [...untouched(blocks), { content: paragraph(typed) }],
        });

        expect(saved.at(-1)).toMatchObject({ text: stored });
      });

      it.each([
        [
          "styling",
          "Approved by the board {: .hidden }",
          "Approved by the board \\{: .hidden }",
        ],
        ["a placeholder", "Dear {{ name }},", "Dear \\{\\{ name }},"],
        ["an id", "See {#scope}", "See \\{#scope}"],
      ])("saves %s in curly brackets as typed, escaped", (_name, typed, stored) => {
        const blocks = opened("samples/paragraphs");
        const saved = buildSave(blocks, {
          parts: [...untouched(blocks), { content: paragraph(typed) }],
        });

        expect(saved.at(-1)).toMatchObject({ text: stored });
      });

      it("saves styling in curly brackets inside code as typed, since no reader styles code", () => {
        const blocks = opened("samples/paragraphs");
        const inline: JSONContent = {
          type: "paragraph",
          content: [
            { type: "text", text: "Use " },
            { type: "text", text: "{: .hidden }", marks: [{ type: "code" }] },
            { type: "text", text: " to hide a line." },
          ],
        };
        const sample: JSONContent = {
          type: "codeBlock",
          content: [{ type: "text", text: "{: .hidden }" }],
        };
        const saved = buildSave(blocks, {
          parts: [...untouched(blocks), { content: inline }, { content: sample }],
        });

        expect(saved.slice(-2)).toMatchObject([
          { text: "Use `{: .hidden }` to hide a line." },
          { text: "```\n{: .hidden }\n```" },
        ]);
      });

      it("saves such a line after a line break, and inside a list", () => {
        const blocks = opened("samples/paragraphs");
        const afterBreak: JSONContent = {
          type: "paragraph",
          content: [
            { type: "text", text: "Steps:" },
            { type: "hardBreak" },
            { type: "text", text: "1) Check the NHS number" },
          ],
        };
        const underlined: JSONContent = {
          type: "paragraph",
          content: [
            { type: "text", text: "Title" },
            { type: "hardBreak" },
            { type: "text", text: "===" },
          ],
        };
        const inList: JSONContent = {
          type: "bulletList",
          content: [{ type: "listItem", content: [paragraph("1) Check the NHS number")] }],
        };
        const saved = buildSave(blocks, {
          parts: [
            ...untouched(blocks),
            { content: afterBreak },
            { content: underlined },
            { content: inList },
          ],
        });

        expect(saved.slice(-3)).toMatchObject([
          { text: "Steps:  \n1\\) Check the NHS number" },
          { text: "Title  \n&#61;==" },
          { text: "- 1\\) Check the NHS number" },
        ]);
      });

      it("saves a backslash typed at the end of a line, which the editor writes as two", () => {
        const blocks = opened("samples/paragraphs");
        const typed = paragraph("Saved in C:\\Shared\\Safety\\");

        expect(() =>
          buildSave(blocks, { parts: [...untouched(blocks), { content: typed }] }),
        ).not.toThrow();
      });

      it("saves a code sample whose line ends with a backslash, which every reader shows as typed", () => {
        // Code is written as typed, with no escapes, so the line really ends
        // in one backslash. Inside code that is safe, as for a folder path.
        const blocks = opened("samples/paragraphs");
        const sample: JSONContent = {
          type: "codeBlock",
          content: [{ type: "text", text: "C:\\folder\\" }],
        };
        const entries = buildSave(blocks, {
          parts: [...untouched(blocks), { content: sample }],
        });

        const written = entries.flatMap((entry) => ("text" in entry ? [entry.text] : []));

        expect(written).toContain("```\nC:\\folder\\\n```");
      });
    });

    describe("when a line starts with spaces or a tab, which the PDF does not show", () => {
      function refusedFor(content: JSONContent): DocumentIntegrityError {
        const blocks = opened("samples/paragraphs");

        return refusal(() => buildSave(blocks, { parts: [...untouched(blocks), { content }] }));
      }

      it.each([
        ["one space", " Indented once."],
        ["two spaces", "  Indented twice."],
        ["four spaces, which Markdown reads as a code sample", "    Indented four times."],
        ["a tab", "\tIndented with a tab."],
        ["a non-breaking space, as pasted from Word", "\u00a0Pasted from Word."],
        ["two non-breaking spaces", "\u00a0\u00a0Pasted twice."],
      ])("refuses %s, and says what to use instead", (_name, text) => {
        const message = refusedFor(paragraph(text)).message;

        expect(message).toContain("starts with spaces or a tab");
        expect(message).toContain(`The line \u201c${text.trim()}\u201d`);
        expect(message).toContain("Safety files do not allow this.");
        expect(message).toContain("use a list, a quote, a callout box or a table");
      });

      it("refuses a line after a line break, and a heading", () => {
        const broken: JSONContent = {
          type: "paragraph",
          content: [
            { type: "text", text: "First line." },
            { type: "hardBreak" },
            { type: "text", text: "  Second line." },
          ],
        };
        const heading: JSONContent = {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: " Review" }],
        };

        expect(refusedFor(broken).message).toContain("\u201cSecond line.\u201d");
        expect(refusedFor(heading).message).toContain("\u201cReview\u201d");
      });

      it.each([
        [
          "a bullet",
          {
            type: "bulletList",
            content: [{ type: "listItem", content: [paragraph("\u00a0Item")] }],
          },
        ],
        ["a quote", { type: "blockquote", content: [paragraph("\u00a0Quoted")] }],
        [
          "a heading",
          {
            type: "heading",
            attrs: { level: 2 },
            content: [{ type: "text", text: "\u00a0Scope" }],
          },
        ],
      ])(
        "refuses a non-breaking space opening %s, as it would an ordinary space",
        (_name, content) => {
          expect(refusedFor(content).message).toContain("starts with spaces or a tab");
        },
      );

      it("saves a non-breaking space inside a line, which every reader keeps", () => {
        const blocks = opened("samples/paragraphs");
        const entries = buildSave(blocks, {
          parts: [...untouched(blocks), { content: paragraph("Take 10\u00a0mg.") }],
        });

        expect(entries.at(-1)).toMatchObject({ text: "Take 10\u00a0mg." });
      });

      it("refuses a paragraph of nothing but spaces, with no words to quote", () => {
        const message = refusedFor(paragraph("   ")).message;

        expect(message).toContain("starts with spaces or a tab");
        expect(message).toContain("A line you changed starts with spaces or a tab.");
        expect(message).not.toContain("\u201c");
      });

      it("shortens a long line in the message", () => {
        const message = refusedFor(paragraph(`  ${"Dose review ".repeat(10)}`)).message;

        expect(message).toContain("\u201cDose review Dose review Dose review Dose…\u201d");
      });

      it("never splits a character in two when it shortens the line", () => {
        // Each pill is two code units, so after five letters the 40th unit
        // falls inside one. The line is cut after 40 characters instead.
        const message = refusedFor(paragraph(`  Doses${"\u{1F48A}".repeat(40)}`)).message;
        const quote = /\u201c(.*)\u201d/u.exec(message)?.[1] ?? "";

        expect(quote).toBe(`Doses${"\u{1F48A}".repeat(35)}\u2026`);
        expect(quote).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
      });

      it("but not in a table cell, whose padding takes the spaces in", () => {
        const blocks = opened("samples/table-with-alignment");
        const table = blocks.find((each) => each.content?.type === "table");

        if (!table?.content) throw new Error("The sample has no editable table");

        const content = withText(table.content, "Dr B. Example", "  Dr C. Example");
        const parts = untouched(blocks).map((part) =>
          "id" in part && part.id === table.block.id ? { id: part.id, content } : part,
        );
        const [changed] = written(buildSave(blocks, { parts }));

        expect(changed?.text).toContain("| Dr C. Example |");
      });

      it("but not spaces inside a line, or at its end", () => {
        const blocks = opened("samples/paragraphs");
        const parts = [
          ...untouched(blocks),
          { content: paragraph("Dose  5 mg, then  review. ") },
        ];

        expect(() => buildSave(blocks, { parts })).not.toThrow();
      });
    });

    it("when a changed block holds formatting with no plain form", () => {
      const blocks = opened("samples/paragraphs");
      const struck: JSONContent = {
        type: "paragraph",
        content: [{ type: "text", text: "Approved", marks: [{ type: "strike" }] }],
      };

      expect(
        refusal(() => buildSave(blocks, { parts: [...untouched(blocks), { content: struck }] }))
          .message,
      ).toContain("cannot store as you see it");
    });

    it("when a changed block holds a form the file's readers show differently", () => {
      // An address left as plain text: the editor's dialect reads it as a
      // link, and the file's readers as text. No form of it reads the same
      // to both, so only a link to it can be saved.
      const blocks = opened("samples/paragraphs");
      const text: JSONContent = {
        type: "paragraph",
        content: [{ type: "text", text: "See https://example.org/notes for more." }],
      };

      expect(
        refusal(() => buildSave(blocks, { parts: [...untouched(blocks), { content: text }] }))
          .message,
      ).toBe(
        "Nothing was saved. The part starting \u201cSee https://example.org/notes for more.\u201d would not be stored as you see it.",
      );
    });

    it("but not when a changed block holds a link whose words are its own address", () => {
      // The editor writes it in full, which every reader shows as a link.
      const blocks = opened("samples/paragraphs");
      const address = "https://example.org/notes";
      const link: JSONContent = {
        type: "paragraph",
        content: [
          { type: "text", text: address, marks: [{ type: "link", attrs: { href: address } }] },
        ],
      };
      const entries = buildSave(blocks, { parts: [...untouched(blocks), { content: link }] });

      expect(written(entries).map((entry) => entry.text)).toEqual([`[${address}](${address})`]);
    });

    it("but not when a changed cell sits beside the Clinical Safety Officer's address", () => {
      // The template writes the address in angle brackets, which every reader
      // shows as a link, so the table opens. The editor writes it back in
      // full, which every reader shows as a link too, so the change is saved.
      const blocks = opened("demo/clinical-risk-management-plan");
      const table = blocks.find((each) =>
        each.block.text.includes("Professional registration"),
      );

      if (!table?.content) throw new Error("The demo's officer table does not open");

      const parts = untouched(blocks).map((part) =>
        "id" in part && part.id === table.block.id
          ? { id: part.id, content: withText(table.content!, "GMC 7654321", "GMC 1234567") }
          : part,
      );

      expect(table.editable).toBe(true);
      const [cell] = written(buildSave(blocks, { parts }));
      expect(cell?.text).toContain("GMC 1234567");
      expect(cell?.text).toContain(
        "[a.patel@riverbank.example.nhs.uk](mailto:a.patel@riverbank.example.nhs.uk)",
      );
    });

    it("but not when a changed block holds a bold link", () => {
      const blocks = opened("samples/paragraphs");
      const link: JSONContent = {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "the plan",
            marks: [
              { type: "link", attrs: { href: "https://example.org/plan" } },
              { type: "bold" },
            ],
          },
        ],
      };
      const entries = buildSave(blocks, { parts: [...untouched(blocks), { content: link }] });

      expect(written(entries)).toHaveLength(1);
    });

    it("when a kept block no longer shows what was stored", () => {
      const [first] = opened("samples/paragraphs");

      if (!first) throw new Error("The sample has no blocks");

      const tampered = {
        ...first,
        block: { ...first.block, structure: structureOf("Other.") },
      };

      expect(
        refusal(() => buildSave([tampered], { parts: untouched([tampered]) })).blocks,
      ).toEqual([first.block.id]);
    });
  });

  it("sends only kept entries for any document opened and saved untouched", () => {
    // Whatever a document holds, opening it and saving it changes nothing:
    // every block is named as kept, in order, with the hash it came with.
    // The server is stood in for by the browser's own reading, and locks
    // blocks at random, as a real one might.
    const blockTexts = fc.oneof(
      generatedDocument.map((content) => content.map((node) => writeOne(node))),
      fc.array(fc.string({ maxLength: 60 }), { minLength: 1, maxLength: 4 }),
    );

    fc.assert(
      fc.property(
        blockTexts,
        fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }),
        (texts, locks) => {
          const blocks = classifyBlocks(
            texts.map((text, id) => ({
              id,
              kind: "paragraph",
              text,
              sha256: `hash ${String(id)}`,
              structure: readingOrNothing(text),
              editable: locks[id] !== true,
            })),
          );
          const entries = buildSave(blocks, { parts: untouched(blocks) });

          expect(
            entries.map((entry) => ("kept" in entry ? [entry.kept, entry.hash] : null)),
          ).toEqual(texts.map((_text, id) => [id, `hash ${String(id)}`]));
          expect(blocks.map((each) => each.block.text)).toEqual(texts);
        },
      ),
      { numRuns: 60 },
    );
  }, 120_000);
});

describe("classifyField", () => {
  it("opens a plain narrative as formatted text", () => {
    const narrative = [
      "## Notes",
      "",
      "Identified during the pathway walkthrough with the **ward team**.",
      "",
      "- The ward list sorts by bed.",
      "- Two patients share a surname.",
      "",
      "See the [release notes](https://example.org/notes).",
    ].join("\n");

    expect(classifyField(narrative)).toEqual({ editable: true, reason: null });
  });

  it("opens an empty narrative", () => {
    expect(classifyField("")).toEqual({ editable: true, reason: null });
    expect(classifyField("  \n")).toEqual({ editable: true, reason: null });
  });

  it.each([
    ["a callout", '!!! note "Check"\n    Before every clinic.'],
    ["a collapsible callout", '??? note "Check"\n    Before every clinic.'],
    ["content tabs", '=== "Clinic"\n    Text for the clinic.'],
    ["an attribute list", "A paragraph.\n{: .wide }"],
    ["a footnote", "A claim.[^1]\n\n[^1]: The source."],
    ["an abbreviation", "The CSO signs.\n\n*[CSO]: Clinical Safety Officer"],
    ["a list nested by two spaces", "- Parent\n  - Child"],
    ["a list nested by a tab", "- Parent\n\t- Child"],
    ["a numbered list that starts above one", "3. Three\n4. Four"],
    ["a numbered list written with brackets", "1) One\n2) Two"],
    ["a web address written bare", "See https://example.org/notes for more."],
    ["a web address that starts with www", "See www.example.org for more."],
    ["an email address written bare", "Write to safety@example.org today."],
    ["a heading with no space after its hash", "#Notes"],
    ["a heading closed with hashes", "## Notes ##"],
    ["two quotes, one after the other", "> One.\n\n> Two."],
    ["a table with headings and no rows", "| A | B |\n| --- | --- |"],
    ["a link defined away from where it is used", "[notes]\n\n[notes]: /notes"],
    ["a backslash at the end of a line", "One\\\nTwo"],
    ["a list straight under a line of text", "Text.\n- One\n- Two"],
  ])("locks the whole of a narrative that holds %s", (_what, construct) => {
    const narrative = `Plain text first.\n\n${construct}\n\nPlain text after.`;

    expect(classifyField(narrative)).toEqual({
      editable: false,
      reason: "it holds formatting the two dialects read differently",
    });
  });

  it("does not mind a numbered list that starts at one, however long", () => {
    expect(classifyField("1. One\n2. Two\n3. Three").editable).toBe(true);
    expect(
      classifyField("Text.\n\n1. One\n2. Two\n\nMore.\n\n1. Again\n2. And again").editable,
    ).toBe(true);
  });

  it("does not mind an escaped backslash at the end of a line, but locks a lone one", () => {
    expect(classifyField("Saved in C:\\\\Shared\\\\Safety\\\\\nNext line.").editable).toBe(
      true,
    );
    expect(classifyField("Saved in C:\\\\Shared\\\\Safety\\\\\\\nNext line.").editable).toBe(
      false,
    );
    // Inside a code sample every reader shows the backslash as typed.
    expect(classifyField("```\nC:\\folder\\\n```\n\nNext line.").editable).toBe(true);
  });

  it("does not take the at sign in a name for an email address", () => {
    expect(classifyField("BP@Home is for routine monitoring.").editable).toBe(true);
  });

  it("does not mind a web address inside a link", () => {
    expect(classifyField("See [the notes](https://example.org/notes).").editable).toBe(true);
    expect(classifyField("See [the notes](https://www.example.org/notes).").editable).toBe(
      true,
    );
  });

  it.each([
    ["a web address", "See [https://example.org/a](https://example.org/a) now."],
    ["a web address starting www", "See [www.example.org](https://www.example.org) now."],
    ["an email address", "Write to [a.b@example.org](mailto:a.b@example.org) now."],
  ])("opens %s the editor wrote in full, as its own link's words", (_what, text) => {
    expect(classifyField(text)).toEqual({ editable: true, reason: null });
  });

  it("does not take a bold or italic link for an abbreviation", () => {
    // The editor writes the link outside the bold, so this text is locked
    // for not being in its form, and not for holding an abbreviation.
    expect(classifyField("See **[the plan](https://example.org/plan)** today.").reason).toBe(
      "it is not written as the editor writes it",
    );
    expect(classifyField("See *[the plan](https://example.org/plan)* today.").reason).toBe(
      "it is not written as the editor writes it",
    );
    expect(classifyField("See [**the plan**](https://example.org/plan) today.").editable).toBe(
      true,
    );
  });

  it.each([
    ["in square brackets", "See [https://example.org] for more."],
    ["after a stray angle bracket", "See <https://example.org for more."],
    ["after a link's opening bracket", "See [more](https://example.org and so on."],
  ])("locks a narrative with a web address written bare %s", (_where, text) => {
    expect(classifyField(text).editable).toBe(false);
  });

  it("locks a narrative that is not, character for character, what the editor writes", () => {
    // Every reader shows this the same, and the editor would too. But
    // saved untouched it would come back as **Bold**, a change nobody made.
    expect(classifyField("__Bold__ text.")).toEqual({
      editable: false,
      reason: "it is not written as the editor writes it",
    });
  });

  it("opens each of the demo's narratives, and would save each untouched as it is", () => {
    const narratives = JSON.parse(
      readFileSync(path.join(CORPUS, "demo", "narratives.json"), "utf8"),
    ) as { id: string; body: string }[];

    expect(narratives.length).toBeGreaterThan(0);

    for (const narrative of narratives) {
      expect(classifyField(narrative.body), narrative.id).toEqual({
        editable: true,
        reason: null,
      });
      expect(throughTheEditor(narrative.body).trimEnd(), narrative.id).toBe(
        narrative.body.trimEnd(),
      );
    }
  });

  it("opens a narrative that escapes a hash, which the editor writes back the same", () => {
    expect(classifyField("\\# not a heading")).toEqual({ editable: true, reason: null });
  });

  it("locks a narrative holding styling in curly brackets, which the website can hide", () => {
    expect(classifyField("Approved by the board\n{: .hidden }")).toEqual({
      editable: false,
      reason: "it holds formatting the two dialects read differently",
    });
  });

  it("locks a narrative holding a tilde after a backslash, which Turva shows with the backslash", () => {
    expect(classifyField("Room 7\\~8")).toEqual({
      editable: false,
      reason: "it holds formatting the two dialects read differently",
    });
  });

  it.each([
    ["as a reference", "Room 7&#126;8"],
    ["in code", "Use `\\~` for a tilde."],
    ["after an escaped backslash", "C:\\\\&#126;temp"],
  ])("opens a narrative whose tilde is written %s", (_name, text) => {
    expect(classifyField(text)).toEqual({ editable: true, reason: null });
  });

  it.each([
    ["escaped", "Approved by the board \\{: .hidden }"],
    ["in code", "Use `{: .hidden }` to hide a line."],
    ["in a code sample", "```\n{: .hidden }\n```"],
  ])("opens a narrative whose styling in curly brackets is %s", (_name, text) => {
    expect(classifyField(text)).toEqual({ editable: true, reason: null });
  });

  it.each([
    ["an image", "![a chart](https://example.org/chart.png)"],
    ["raw HTML", '<div onclick="x()">Inside.</div>'],
    ["text that looks like a tag", "Restart <pod-name> now."],
    ["struck-through text", "The ~~old~~ dose."],
    ["a task list", "- [ ] Check the dose"],
  ])("locks a narrative that holds %s, without reading it into the editor", (_what, text) => {
    expect(classifyField(text).editable).toBe(false);
    expect(document.querySelector("img, [onclick]")).toBeNull();
  });

  it("locks a narrative it cannot read", () => {
    expect(classifyField(`${"> ".repeat(60)}Deep.`).editable).toBe(false);
  });
});

function writeOne(node: JSONContent): string {
  const one = new Editor({
    extensions: markdownEditorExtensions(),
    content: { type: "doc", content: [node] },
  });

  try {
    return one.getMarkdown();
  } finally {
    one.destroy();
  }
}

function readingOrNothing(text: string): ReturnType<typeof structureOf> {
  try {
    return structureOf(text);
  } catch {
    return [];
  }
}

describe("the characters nobody can see", () => {
  it("are the server's, by the copy both suites check", () => {
    const shared = JSON.parse(
      readFileSync(path.join(CORPUS, "invisible-characters.json"), "utf8"),
    ) as Record<string, string>;

    expect(Object.entries(INVISIBLE_CHARACTERS)).toEqual(Object.entries(shared));
  });

  it("are taken out of pasted text, each one, and a tab becomes four spaces", () => {
    const every = Object.keys(INVISIBLE_CHARACTERS).join("");

    expect(cleanedForPaste(`a${every}b\tc`)).toEqual({
      text: "ab    c",
      removedInvisible: Object.keys(INVISIBLE_CHARACTERS),
    });
    expect(cleanedForPaste("a\tb")).toEqual({ text: "a    b", removedInvisible: [] });
    expect(cleanedForPaste("Plain.")).toEqual({ text: "Plain.", removedInvisible: [] });
  });

  it("are named once each, in the list's order, however often and in whatever order they came", () => {
    expect(cleanedForPaste("\u202eA\u200bB\u200bC\u202e").removedInvisible).toEqual([
      "\u200b",
      "\u202e",
    ]);
  });
});

describe("the notice after a paste took out characters nobody can see", () => {
  it("says nothing when none was taken out", () => {
    expect(invisibleNotice([])).toBeNull();
  });

  it("names a zero-width space, and says nothing visible changed", () => {
    expect(invisibleNotice(["\u200b"])).toBe(
      "A zero-width space, which cannot be seen, was taken out of what you pasted. Nothing you can see has changed.",
    );
  });

  it("names each kind when there are several, as a person would list them", () => {
    expect(invisibleNotice(["\u200b", "\u2060", "\ufeff"])).toBe(
      "Characters that cannot be seen were taken out of what you pasted: a zero-width space, a word joiner and a byte-order mark. Nothing you can see has changed.",
    );
  });

  it("asks for the order of the words to be checked when a direction control was taken out", () => {
    expect(invisibleNotice(["\u202e"])).toBe(
      "A right-to-left override, which cannot be seen, was taken out of what you pasted. It changes the order text is shown in, so check the words read as you expect.",
    );
    expect(invisibleNotice(["\u200b", "\u202e"])).toBe(
      "Characters that cannot be seen were taken out of what you pasted: a zero-width space and a right-to-left override. One changes the order text is shown in, so check the words read as you expect.",
    );
    expect(invisibleNotice(["\u202a", "\u202c"])).toContain(
      "Some change the order text is shown in",
    );
  });

  it("writes an before a name that starts with a vowel, and never shows the character's code", () => {
    const notice = invisibleNotice(["\u061c"]);

    expect(notice).toMatch(/^An Arabic letter mark, which cannot be seen/);
    expect(notice).not.toContain("U+");
  });

  it("never claims nothing visible changed after a direction control was taken out", () => {
    for (const character of Object.keys(INVISIBLE_CHARACTERS)) {
      const notice = invisibleNotice([character]) ?? "";
      const onlyTakesNoRoom = ["\u200b", "\u2060", "\ufeff"].includes(character);

      expect(notice.includes("Nothing you can see has changed.")).toBe(onlyTakesNoRoom);
    }
  });
});

describe("unlocking a locked part", () => {
  const FOOTNOTE = blocksOf("samples/footnote");

  it("names no lost word for a list nested by two spaces, whose words all survive", () => {
    const [list] = blocksOf("samples/list-nested-by-two-spaces");

    expect(lostWords(list?.text ?? "", list?.structure ?? [])).toEqual([]);
  });

  it("names no lost word for a footnote, which Turva's reader shows as its words", () => {
    // Departed from the plan, which expected the footnote's words to be
    // named. Turva's reader reads "[^1]: ..." as ordinary text, and so
    // does the editor, so no word is lost. What changes is that the site
    // no longer reads it as a footnote, and the server's check on the kept
    // parts refuses that save.
    const definition = FOOTNOTE[1];

    expect(definition?.kind).toBe("definition");
    expect(lostWords(definition?.text ?? "", definition?.structure ?? [])).toEqual([]);
    expect(unlockedMarkdown(definition?.text ?? "")).toBe("\\[^1\\]: The source of the claim.");
  });

  it("names each word the editor cannot show, once, in the order it appears", () => {
    const html = "<div>Kept as it is, as stored.</div>";

    expect(lostWords(html, structureOf(html))).toEqual(["Kept", "as", "it", "is", "stored"]);
    expect(
      lostWords("![A diagram](d.png) Below.", structureOf("![A diagram](d.png) Below.")),
    ).toEqual(["A", "diagram"]);
  });

  it("never reads raw HTML or an image into the editor, and never opens empty", () => {
    expect(unlockedContent("<div>Kept as it is.</div>")).toEqual([{ type: "paragraph" }]);
    expect(unlockedMarkdown("Dose <span>five</span> mg.")).toBe("Dose five mg.");
  });

  it("sends a ticked part as new blocks, each with what the person sees, in its place", () => {
    const html = "<div>Kept as it is.</div>";
    const opened = classifyBlocks([
      block("First.", { id: 0, sha256: "first" }),
      block(html, { id: 1, kind: "html", editable: false, sha256: "html" }),
      block("Last.", { id: 2, sha256: "last" }),
    ]);
    const content = [
      ...unlockedContent("Kept as it is, and edited."),
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Added" }] },
    ];
    const entries = buildSave(opened, {
      parts: [
        { id: 0, content: opened[0]?.content ?? {} },
        { id: 1, unlocked: { content, checked: true } },
        { id: 2, content: opened[2]?.content ?? {} },
      ],
    });

    expect(entries).toEqual([
      { kept: 0, hash: "first", structure: normalised(structureOf("First.")) },
      {
        text: "Kept as it is, and edited.",
        structure: normalised(structureOf("Kept as it is, and edited.")),
      },
      { text: "## Added", structure: expect.any(Array) as unknown },
      { kept: 2, hash: "last", structure: normalised(structureOf("Last.")) },
    ]);
  });

  it("refuses an unlocked footnote, which the site would no longer read as one", () => {
    const opened = classifyBlocks(FOOTNOTE);
    const content = unlockedContent(FOOTNOTE[1]?.text ?? "");

    expect(() =>
      buildSave(opened, {
        parts: [{ id: 0 }, { id: 1, unlocked: { content, checked: true } }, { id: 2 }],
      }),
    ).toThrow("which can be read as a footnote");
  });

  it("refuses every unlocked part whose box is not ticked, naming each", () => {
    const opened = classifyBlocks(FOOTNOTE);
    const unticked = { content: unlockedContent("Changed."), checked: false };

    const save = () =>
      buildSave(opened, {
        parts: [
          { id: 0, unlocked: unticked },
          { id: 1, unlocked: { ...unticked, checked: true } },
          { id: 2, unlocked: unticked },
        ],
      });

    expect(save).toThrow(UncheckedPartsError);
    expect(save).toThrow(/Nothing was saved/);

    try {
      save();
    } catch (error) {
      expect(error).toBeInstanceOf(DocumentIntegrityError);
      expect((error as UncheckedPartsError).blocks).toEqual([0, 2]);
    }
  });

  it("refuses an unlocked part that was never locked, or is shown twice", () => {
    const opened = classifyBlocks([block("An editable paragraph.")]);
    const ticked = { content: unlockedContent("Changed."), checked: true };

    expect(() => buildSave(opened, { parts: [{ id: 0, unlocked: ticked }] })).toThrow(
      "was not a locked part of this document",
    );

    const locked = classifyBlocks(FOOTNOTE);

    expect(() =>
      buildSave(locked, {
        parts: [{ id: 0 }, { id: 1, unlocked: ticked }, { id: 1, unlocked: ticked }, { id: 2 }],
      }),
    ).toThrow("was not a locked part of this document");
  });

  it("refuses an unlocked part also marked as deleted", () => {
    const opened = classifyBlocks(FOOTNOTE);
    const ticked = { content: unlockedContent("Changed."), checked: true };

    expect(() =>
      buildSave(opened, {
        parts: [{ id: 0 }, { id: 1, unlocked: ticked }, { id: 2 }],
        deleted: [1],
      }),
    ).toThrow("marked as deleted but is still there");
  });
});

describe("review: spacing and line endings", () => {
  const empty = { type: "paragraph" };
  const words = (text: string): JSONContent => paragraph(text);

  it.each([
    [
      "callout",
      '!!! note "T"\n    A.',
      (content: JSONContent[]): JSONContent => ({
        type: "callout",
        attrs: { kind: "note", title: "T", collapsible: false, open: false },
        content,
      }),
    ],
    [
      "quote",
      "> A.",
      (content: JSONContent[]): JSONContent => ({ type: "blockquote", content }),
    ],
  ])(
    "saves a %s with an empty line typed in it, storing nothing for the line",
    (_what, text, wrap) => {
      const [opened] = classifyBlocks([block(text, { kind: "quote" })]);

      if (!opened) throw new Error("Nothing opened");

      const entries = buildSave([opened], {
        parts: [{ id: 0, content: wrap([words("A."), empty, words("B.")]) }],
      });
      const [changed] = written(entries);

      expect(changed?.structure).toEqual(
        normalised(shownStructure([wrap([words("A."), words("B.")])])),
      );
      expect(structureOf(changed?.text ?? "")).toHaveLength(1);
    },
  );

  it("refuses a callout left with nothing in it, saying what to do", () => {
    const text = '!!! note "T"\n    A.';
    const [opened] = classifyBlocks([block(text, { kind: "admonition" })]);

    if (!opened?.content) throw new Error("The callout did not open");

    const emptied = { ...opened.content, content: [empty] };

    expect(
      refusal(() => buildSave([opened], { parts: [{ id: 0, content: emptied }] })).message,
    ).toBe(
      "Nothing was saved. A box or quote has nothing in it, which cannot be stored as you see it. Type in it or remove it, then save again.",
    );
    expect(
      refusal(() => buildSave([opened], { parts: [{ id: 0, content: emptied }] })).saysWhatToDo,
    ).toBe(true);
  });
});
