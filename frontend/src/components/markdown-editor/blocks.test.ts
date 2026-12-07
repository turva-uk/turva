/**
 * The browser's checks on a document edited block by block.
 *
 * Every block here is one the server recorded for a corpus file, with
 * `open_blocks()`, so these tests classify and save what the server
 * really sends. `app/safetyfiles/tests/test_editor_corpus.py` fails when
 * a record is out of date.
 */

import { Editor, type JSONContent } from "@tiptap/core";
import fc from "fast-check";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  buildSave,
  classifyBlocks,
  classifyField,
  cleanedForPaste,
  DocumentIntegrityError,
  INVISIBLE_CHARACTERS,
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

/** Every written entry: one edited as Markdown fails the test, since none of these expect one. */
function written(entries: SaveEntry[]): WrittenEntry[] {
  return entries.filter((entry): entry is WrittenEntry => {
    if ("markdown" in entry) throw new Error("A part was sent as Markdown");

    return "text" in entry;
  });
}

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

    it("locks an escaped hash, which the editor would write back as a heading", () => {
      const [escaped] = opened("samples/escaped-hash");

      expect(escaped?.block.editable).toBe(true);
      expect(escaped?.editable).toBe(false);
      expect(escaped?.reason).toBe("the editor writes it differently");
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

    expect(refusal(() => buildSave(blocks, { parts })).message).toBe(
      "Nothing was saved. A part you changed would not be shown on the published site as you see it.",
    );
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
      // The editor writes this text without an escape, and it reads back
      // as a heading. The person typed a paragraph.
      const blocks = opened("samples/paragraphs");
      const parts = [...untouched(blocks), { content: paragraph("# not a heading") }];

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
      ).toContain("Nothing was saved. A part you changed would not be");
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

  it("locks a narrative the editor would write back differently", () => {
    expect(classifyField("\\# not a heading")).toEqual({
      editable: false,
      reason: "the editor writes it differently",
    });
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
      removedInvisible: true,
    });
    expect(cleanedForPaste("a\tb")).toEqual({ text: "a    b", removedInvisible: false });
    expect(cleanedForPaste("Plain.")).toEqual({ text: "Plain.", removedInvisible: false });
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
    ).toThrow("would not be shown on the published site as you see it");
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

describe("editing a locked part's Markdown", () => {
  const html = "<div>Kept as it is.</div>";
  const opened = (): ClassifiedBlock[] =>
    classifyBlocks([
      block("First.", { id: 0, sha256: "first" }),
      block(html, { id: 1, kind: "html", editable: false, sha256: "html" }),
      block("Last.", { id: 2, sha256: "last" }),
    ]);
  const withMarkdown = (
    blocks: ClassifiedBlock[],
    text: string,
    checked = true,
  ): EditedPart[] =>
    untouched(blocks).map((part) =>
      "id" in part && part.id === 1 ? { id: 1, markdown: { text, checked } } : part,
    );

  it("sends the Markdown written, marked as Markdown, in its place, and keeps the rest", () => {
    const blocks = opened();
    const entries = buildSave(blocks, { parts: withMarkdown(blocks, "<div>Changed.</div>") });

    expect(entries).toEqual([
      { kept: 0, hash: "first", structure: normalised(structureOf("First.")) },
      { text: "<div>Changed.</div>", markdown: true },
      { kept: 2, hash: "last", structure: normalised(structureOf("Last.")) },
    ]);
  });

  it("refuses a save while its box is unticked, naming it", () => {
    const blocks = opened();
    const error = refusal(() =>
      buildSave(blocks, { parts: withMarkdown(blocks, "<div>Changed.</div>", false) }),
    );

    expect(error).toBeInstanceOf(UncheckedPartsError);
    expect(error.blocks).toEqual([1]);
  });

  it("keeps the part byte for byte when its Markdown is what was stored", () => {
    const blocks = opened();
    const entries = buildSave(blocks, { parts: withMarkdown(blocks, html) });

    expect(entries[1]).toEqual({ kept: 1, hash: "html" });
  });

  it("refuses empty Markdown, rather than deleting the part unasked", () => {
    const blocks = opened();

    expect(
      refusal(() => buildSave(blocks, { parts: withMarkdown(blocks, "  \n") })).message,
    ).toBe(
      "Nothing was saved. A part you edited as Markdown is empty. Put back the original, or delete the part, then save again.",
    );
  });

  it("refuses Markdown for a part that was never locked", () => {
    const blocks = opened();
    const parts = untouched(blocks).map((part) =>
      "id" in part && part.id === 0
        ? { id: 0, markdown: { text: "Edited.", checked: true } }
        : part,
    );

    expect(refusal(() => buildSave(blocks, { parts })).message).toBe(
      "Nothing was saved. A part edited as Markdown was not a locked part of this document.",
    );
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
  });

  it("keeps a locked part whose Markdown differs from what was stored only in its line endings", () => {
    const stored = "<div>\r\nKept as it is.\r\n</div>";
    const blocks = classifyBlocks([
      block(stored, { kind: "html", editable: false, sha256: "html" }),
    ]);
    const entries = buildSave(blocks, {
      parts: [{ id: 0, markdown: { text: "<div>\nKept as it is.\n</div>", checked: false } }],
    });

    expect(entries).toEqual([{ kept: 0, hash: "html" }]);
  });
});
