/**
 * Underline and strikethrough, made only where a safety file's own site
 * shows them.
 *
 * `fixtures/marks.json` is the server's reading of each sample, recorded by
 * `app/safetyfiles/tests/test_editor_corpus.py`, which fails when it is out
 * of date. Where the site shows both, the browser must read every sample
 * as the server does, or a part the person sees one way would be stored
 * another.
 */

import { Editor, getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { buildSave, classifyBlocks, type OpenedBlock } from "./blocks";
import { caretsAsReferences, markdownEditorExtensions } from "./extensions";
import records from "./fixtures/marks.json";
import { normalised, structureOf, type StructureNode } from "./structure";

interface MarksRecord {
  source: string;
  marks: boolean;
  reading: StructureNode[];
}

const MARKED = (records as MarksRecord[]).filter((record) => record.marks);

function opened(text: string, marks: boolean, editable = true): OpenedBlock {
  return {
    id: 0,
    kind: "paragraph",
    text,
    sha256: "0".repeat(64),
    structure: structureOf(text, marks),
    editable,
  };
}

function editor(markdown: string, marks: boolean): Editor {
  return new Editor({
    extensions: markdownEditorExtensions({ marks }),
    content: markdown,
    contentType: "markdown",
  });
}

describe("the browser's reading where the site shows underline and strikethrough", () => {
  it.each(MARKED.map((record) => [record.source, record] as const))(
    "reads %j as the server does",
    (_source, record) => {
      expect(normalised(structureOf(record.source, true))).toEqual(record.reading);
    },
  );

  it("reads neither where the site shows them as typed", () => {
    const tags = JSON.stringify(structureOf("^^Checked^^ twice.", false));

    expect(tags).not.toContain('"ins"');
  });
});

describe("the editor's underline and strikethrough", () => {
  it("has neither mark where the site shows them as typed", () => {
    const schema = getSchema(markdownEditorExtensions());

    expect(schema.marks["underline"]).toBeUndefined();
    expect(schema.marks["strike"]).toBeUndefined();
  });

  it("has both where the site shows them", () => {
    const schema = getSchema(markdownEditorExtensions({ marks: true }));

    expect(schema.marks["underline"]).toBeDefined();
    expect(schema.marks["strike"]).toBeDefined();
  });

  it("writes underline as ^^words^^ and strikethrough as ~~words~~", () => {
    const current = editor("Checked twice.", true);

    current.commands.setTextSelection({ from: 1, to: 8 });
    current.commands.toggleUnderline();
    current.commands.setTextSelection({ from: 9, to: 14 });
    current.commands.toggleStrike();

    expect(current.getMarkdown()).toBe("^^Checked^^ ~~twice~~.");
    current.destroy();
  });

  it("reads ^^words^^ and ~~words~~ back as it wrote them", () => {
    const current = editor("^^Checked^^ ~~twice~~.", true);

    expect(current.getMarkdown()).toBe("^^Checked^^ ~~twice~~.");
    current.destroy();
  });

  it("makes strikethrough from typed ~~words~~ only where the site shows it", () => {
    for (const marks of [true, false]) {
      const current = editor("", marks);

      current.commands.focus();
      for (const character of "~~gone~~") {
        const { from, to } = current.state.selection;

        if (
          !current.view.someProp("handleTextInput", (handle) =>
            handle(current.view, from, to, character, () =>
              current.state.tr.insertText(character, from, to),
            ),
          )
        ) {
          current.view.dispatch(current.state.tr.insertText(character, from, to));
        }
      }

      const struck = JSON.stringify(current.getJSON()).includes('"strike"');

      expect(struck).toBe(marks);
      current.destroy();
    }
  });

  it("writes a caret typed as words as a reference where the site shows underline", () => {
    const current = editor("", true);

    current.commands.insertContent("^^Not underlined^^ and 2^3");

    expect(current.getMarkdown()).toBe("&#94;&#94;Not underlined&#94;&#94; and 2&#94;3");
    expect(caretsAsReferences("a^b")).toBe("a&#94;b");
    current.destroy();
  });

  it("leaves a caret as typed where the site shows no underline", () => {
    const current = editor("", false);

    current.commands.insertContent("2^3");

    expect(current.getMarkdown()).toBe("2^3");
    current.destroy();
  });
});

describe("a part holding underline or strikethrough", () => {
  const TEXT = "^^Checked^^ and ~~withdrawn~~.";

  it("opens for editing where the site shows them", () => {
    const [part] = classifyBlocks([opened(TEXT, true)], true);

    expect(part?.editable).toBe(true);
  });

  it("is locked where it does not, even when the server would open it", () => {
    const [part] = classifyBlocks([opened(TEXT, true)], false);

    expect(part?.editable).toBe(false);
  });

  it("is saved as typed, with what the person saw", () => {
    const classified = classifyBlocks([opened("One.", true)], true);
    const [entry] = buildSave(classified, {
      parts: [
        {
          id: 0,
          content: {
            type: "paragraph",
            content: [
              { type: "text", text: "Checked", marks: [{ type: "underline" }] },
              { type: "text", text: " and " },
              { type: "text", text: "withdrawn", marks: [{ type: "strike" }] },
              { type: "text", text: "." },
            ],
          },
        },
      ],
      marks: true,
    });

    expect(entry).toMatchObject({ text: TEXT });
    expect(JSON.stringify(entry)).toContain('"ins"');
  });
});
