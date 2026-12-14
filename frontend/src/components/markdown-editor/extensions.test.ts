/**
 * A document goes through the editor and comes back with everything in
 * it: above all its tables, which the editor once dropped, so saving
 * wrote a safety file's document back without them.
 */

import { afterEach, describe, expect, it } from "vitest";
import { Editor, type JSONContent } from "@tiptap/core";
import fc from "fast-check";
import { readFileSync } from "node:fs";
import path from "node:path";
import { markdownEditorExtensions } from "./extensions";
import { fidelityParser, structureOf } from "./structure";
import { generatedDocument, paragraph } from "./generatedDocuments";

/**
 * Whether a whole document reads the same after the editor has read it and
 * written it out. Looser than `classifyBlocks`, which also holds each block
 * to the server's reading: this checks only that nothing a reader sees, the
 * template's tables and notes above all, is lost on the way through.
 */
function keepsTheReading(markdown: string): boolean {
  const editor = new Editor({
    extensions: markdownEditorExtensions(),
    content: markdown,
    contentType: "markdown",
  });

  try {
    return fidelityParser.parse(editor.getMarkdown()) === fidelityParser.parse(markdown);
  } finally {
    editor.destroy();
  }
}

/**
 * The Clinical Risk Management Plan as a new file has it: the template,
 * with its placeholders filled as the Riverbank demo fills them. The
 * template on its own passed, with `{{ cso_email }}` where the address
 * goes, while the filled plan was refused.
 */
function filledPlan(): string {
  const template = readFileSync(
    path.resolve(
      __dirname,
      "../../../../safety-file-templates/dcb0160-deployment/docs/clinical-risk-management-plan.md",
    ),
    "utf8",
  );
  const values: Record<string, string> = {
    name: "BP@Home remote blood pressure monitoring",
    organisation: "Riverbank Health Federation",
    cso_name: "Dr Anita Patel",
    cso_registration: "GMC 7654321",
    cso_email: "a.patel@riverbank.example.nhs.uk",
    risk_acceptability_criteria: "Risks at level 4 & above must be reduced.",
    governance: "Reviewed by the federation's safety & quality group.",
  };

  return template.replace(/\{\{ (\w+) \}\}/g, (_m, key: string) => values[key] ?? key);
}

/** The Clinical Risk Management Plan's table of the officer, as the template has it. */
const OFFICER = [
  "## 2. Clinical Safety Officer",
  "",
  "|                           |                        |",
  "| ------------------------- | ---------------------- |",
  "| Name                      | {{ cso_name }}         |",
  "| Professional registration | {{ cso_registration }} |",
  "| Contact                   | {{ cso_email }}        |",
  "",
  "The Clinical Safety Officer may halt the deployment.",
].join("\n");

/** A scale with a header row of words, as the severity scale might be written. */
const SCALE = [
  "| Score | Meaning |",
  "| ----- | ------- |",
  "| 1     | Minor   |",
  "| 2     | Significant |",
].join("\n");

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

/**
 * What the editor holds after *text* is typed into an empty one, a
 * character at a time, so its typing shortcuts run as they do for a person.
 */
function typed(text: string): JSONContent[] {
  editor?.destroy();
  const typing = new Editor({ extensions: markdownEditorExtensions() });
  editor = typing;

  for (const character of text) {
    const { from, to } = typing.state.selection;
    const insert = () => typing.state.tr.insertText(character, from, to);
    const shortcut = typing.view.someProp("handleTextInput", (handle) =>
      handle(typing.view, from, to, character, insert),
    );

    if (shortcut !== true) typing.view.dispatch(insert());
  }

  return typing.getJSON().content ?? [];
}

/** The Markdown the editor writes for *source*, untouched. */
function throughTheEditor(source: string): string {
  editor?.destroy();
  editor = new Editor({
    extensions: markdownEditorExtensions(),
    content: source,
    contentType: "markdown",
  });

  return editor.getMarkdown();
}

/**
 * A table's rows as their cells' words, so padding does not count, and
 * nor does a backslash escape: the editor writes `cso_name` as
 * `cso\\_name`, which Markdown reads as the same thing.
 */
function rows(markdown: string): string[][] {
  return markdown
    .split("\n")
    .filter((line) => line.trim().startsWith("|"))
    .map((line) =>
      line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim().replace(/\\(.)/g, "$1")),
    )
    .filter((cells) => !cells.every((cell) => /^:?-+:?$/.test(cell)));
}

describe("the editor's Markdown", () => {
  it("keeps the officer's table, every row and cell", () => {
    const back = throughTheEditor(OFFICER);

    expect(rows(back)).toEqual(rows(OFFICER));
  });

  it("keeps the table a table, with its divider", () => {
    const back = throughTheEditor(OFFICER);

    expect(back).toMatch(/^\|.*\|\n\|\s*:?-+/m);
  });

  it("keeps what is either side of the table", () => {
    const back = throughTheEditor(OFFICER);

    expect(back).toContain("## 2. Clinical Safety Officer");
    expect(back).toContain("The Clinical Safety Officer may halt the deployment.");
  });

  it("keeps a header row of words as the header", () => {
    const back = throughTheEditor(SCALE);

    expect(rows(back)).toEqual(rows(SCALE));
  });

  it("writes the same thing a second time, so saving twice changes nothing", () => {
    const once = throughTheEditor(OFFICER);
    editor?.destroy();
    const twice = throughTheEditor(once);

    expect(twice).toBe(once);
  });

  describe("a note left as an HTML comment", () => {
    const SIGN_OFF = [
      "## 6. Conclusion and sign-off",
      "",
      "<!-- This section is completed by the Clinical Safety Officer at",
      "approval. An unsigned safety case should look unsigned. -->",
      "",
      "|                         |     |",
      "| ----------------------- | --- |",
      "| Clinical Safety Officer |     |",
    ].join("\n");

    it("keeps the comment exactly, line break and all", () => {
      const back = throughTheEditor(SIGN_OFF);

      expect(back).toContain(
        "<!-- This section is completed by the Clinical Safety Officer at\n" +
          "approval. An unsigned safety case should look unsigned. -->",
      );
    });

    it("shows it in the editor as a note the published page leaves out", () => {
      throughTheEditor(SIGN_OFF);

      expect(editor?.getHTML()).toContain("Note, not shown on the published page:");
    });

    it("leaves other HTML to the Markdown extension, as before", () => {
      const back = throughTheEditor("Before.\n\n<p>A paragraph.</p>\n\nAfter.");

      expect(back).toContain("A paragraph.");
      expect(back).not.toContain("<!--");
    });
  });

  describe("keepsTheReading", () => {
    it("is true of the template's documents, tables and notes included", () => {
      expect(keepsTheReading(OFFICER)).toBe(true);
      expect(
        keepsTheReading("## Sign-off\n\n<!-- Completed at approval. -->\n\n---\n\nEnd."),
      ).toBe(true);
    });

    it("does not count formatting written another way", () => {
      expect(keepsTheReading("* one\n* two\n\n__bold__ text")).toBe(true);
    });

    it("is false when the editor would lose words", () => {
      // A comment inside a paragraph, rather than on its own lines, is
      // not a note the editor holds: it would be dropped.
      expect(keepsTheReading("Some text <!-- a note in the line --> more.")).toBe(false);
    });
  });

  describe("an address the editor turned into a link", () => {
    // Written bare, an address is a link to the editor and plain text to
    // Turva's reader, so a save of it was refused. Every reader shows the
    // full form as a link.
    it("is written in full, with its words and its address, an email included", () => {
      const email = "Contact [a.b@x.nhs.uk](mailto:a.b@x.nhs.uk) now.";
      const web = "See [https://x.nhs.uk/a](https://x.nhs.uk/a) here.";

      expect(throughTheEditor(email)).toBe(email);
      editor?.destroy();
      expect(throughTheEditor(web)).toBe(web);
    });

    it("is written in full when it was opened bare in angle brackets", () => {
      expect(throughTheEditor("See <https://x.nhs.uk/a> here.")).toBe(
        "See [https://x.nhs.uk/a](https://x.nhs.uk/a) here.",
      );
    });

    it("leaves a link with words of its own as it is", () => {
      const link = "Read [the guidance](https://x.nhs.uk/guide).";

      expect(throughTheEditor(link)).toBe(link);
    });

    it("writes the officer's address as a link in full", () => {
      const back = throughTheEditor(filledPlan());

      expect(back).toContain(
        "[a.patel@riverbank.example.nhs.uk](mailto:a.patel@riverbank.example.nhs.uk)",
      );
    });
  });

  describe("a line ending inside a paragraph's source", () => {
    // Every reader shows it as a space, so the editor shows a space too,
    // and never a line break the page does not have. It is written back
    // exactly as it was, so a narrative still saves untouched as it is.
    const WRAPPED = "One line\nand   the next,\n  and a third.";

    it("is drawn in a span whose white space collapses to one space", () => {
      editor = new Editor({
        extensions: markdownEditorExtensions(),
        content: WRAPPED,
        contentType: "markdown",
      });

      const endings = [...editor.view.dom.querySelectorAll("[data-source-line-ending]")];

      expect(endings.map((span) => span.textContent)).toEqual(["\n", "\n  "]);
      expect(endings.every((span) => span.className !== "")).toBe(true);
      expect(editor.view.dom.querySelector("br")).toBeNull();
    });

    it("is written back exactly as it was, inside formatting and a list too", () => {
      expect(throughTheEditor(WRAPPED)).toBe(WRAPPED);
      editor?.destroy();
      expect(throughTheEditor("**One\ntwo** and *three\nfour*.")).toBe(
        "**One\ntwo** and *three\nfour*.",
      );
      editor?.destroy();
      expect(throughTheEditor("- one\n    two\n- three")).toBe("- one\n    two\n- three");
    });

    it("leaves a real line break, and code, as they are", () => {
      editor = new Editor({
        extensions: markdownEditorExtensions(),
        content: "One  \ntwo",
        contentType: "markdown",
      });
      expect(editor.view.dom.querySelector("br")).not.toBeNull();
      expect(editor.getMarkdown()).toBe("One  \ntwo");
      editor.destroy();
      expect(throughTheEditor("```\na\nb\n```")).toBe("```\na\nb\n```");
    });
  });

  describe("the plan as a new file has it", () => {
    it("opens: the editor keeps every word, the address and & included", () => {
      expect(keepsTheReading(filledPlan())).toBe(true);
    });

    it("comes back the same a second time, so saving twice changes nothing", () => {
      const once = throughTheEditor(filledPlan());
      editor?.destroy();
      const twice = throughTheEditor(once);

      expect(twice).toBe(once);
    });
  });

  describe("a table changed with the editor's commands", () => {
    const TABLE = "| Score | Meaning |\n| --- | --- |\n| 1 | Minor |";

    /** The table after *change*, with the cursor in its last cell. */
    function changed(change: (e: Editor) => void): string {
      editor = new Editor({
        extensions: markdownEditorExtensions(),
        content: TABLE,
        contentType: "markdown",
      });
      editor.commands.focus("end");
      change(editor);

      return editor.getMarkdown();
    }

    it("saves an added row, and opens again keeping it", () => {
      const back = changed((e) => {
        e.commands.addRowAfter();
      });

      expect(rows(back)).toHaveLength(3);
      expect(keepsTheReading(back)).toBe(true);
    });

    it("saves an added column, and opens again keeping it", () => {
      const back = changed((e) => {
        e.commands.addColumnAfter();
      });

      expect(rows(back).every((row) => row.length === 3)).toBe(true);
      expect(keepsTheReading(back)).toBe(true);
    });

    it("saves a deleted row", () => {
      const back = changed((e) => {
        e.commands.deleteRow();
      });

      expect(rows(back)).toHaveLength(1);
      expect(back).not.toContain("Minor");
    });

    it("saves a deleted column", () => {
      const back = changed((e) => {
        e.commands.deleteColumn();
      });

      expect(back).toContain("Score");
      expect(back).not.toContain("Meaning");
    });
  });
});

/** The Markdown the editor writes for a document built from its own nodes. */
function written(content: JSONContent[]): string {
  editor?.destroy();
  editor = new Editor({
    extensions: markdownEditorExtensions(),
    content: { type: "doc", content },
  });

  return editor.getMarkdown();
}

describe("code samples", () => {
  // A safety document has no need of a new code sample, and the shortcuts
  // made one by accident. One a document already holds still opens.
  it.each([
    ["three backticks and a space", "``` C:\\folder"],
    ["three tildes and a space", "~~~ C:\\folder"],
  ])("are not made by typing %s", (_name, text) => {
    const content = typed(text);

    expect(content.map((node) => node.type)).toEqual(["paragraph"]);
  });

  it("are not made by Ctrl+Alt+C", () => {
    typed("C:\\folder");
    if (!editor) throw new Error("The editor was not made");

    editor.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", { key: "c", ctrlKey: true, altKey: true, bubbles: true }),
    );

    expect(editor.getJSON().content?.map((node) => node.type)).toEqual(["paragraph"]);
  });

  it("a document already holds open as code samples and are written back unchanged", () => {
    const source = "Before.\n\n```\nC:\\folder\\\n```\n\nAfter.";

    expect(throughTheEditor(source)).toBe(source);
    expect(editor?.getJSON().content?.map((node) => node.type)).toEqual([
      "paragraph",
      "codeBlock",
      "paragraph",
    ]);
  });
});

describe("the one written form", () => {
  it("indents nested items four spaces, which every reader of the file nests", () => {
    const source = "- Parent\n  - Child\n    - Grandchild\n- Last";

    expect(throughTheEditor(source)).toBe(
      "- Parent\n    - Child\n        - Grandchild\n- Last",
    );
  });

  it("indents an item's second paragraph four spaces", () => {
    const source = "1. One\n\n   Still one.\n\n2. Two";

    expect(throughTheEditor(source)).toBe("1. One\n\n    Still one.\n\n2. Two");
  });

  it("never writes a tab, even where the source indented with one", () => {
    const source = "- Parent\n\t- Child\n\n1. One\n\n\tStill one.\n";

    expect(throughTheEditor(source)).not.toContain("\t");
  });

  it("puts exactly one blank line between blocks, a table included", () => {
    const source = [
      "# Title",
      "Text straight under the title.",
      "| a | b |",
      "| - | - |",
      "| 1 | 2 |",
      "> A quote.",
      "",
      "```",
      "code",
      "```",
      "- One",
      "- Two",
      "",
      "---",
      "Last.",
    ].join("\n");
    const blocks = throughTheEditor(source).split("\n\n");

    expect(throughTheEditor(source)).not.toMatch(/\n\n\n/);
    expect(blocks.map((block) => block.split("\n")[0])).toEqual([
      "# Title",
      "Text straight under the title.",
      "| a   | b   |",
      "> A quote.",
      "```",
      "- One",
      "---",
      "Last.",
    ]);
  });

  it("keeps an empty paragraph as one more blank line, which no reader shows", () => {
    // Pressing Enter twice leaves an empty paragraph. It is the one thing
    // written as a second blank line, and every reader ignores it.
    expect(throughTheEditor("One.\n\n\n\nTwo.")).toBe("One.\n\n\n\nTwo.");
    expect(structureOf("One.\n\n\n\nTwo.")).toEqual(structureOf("One.\n\nTwo."));
  });

  it("writes a line break as two trailing spaces, however the source wrote it", () => {
    expect(throughTheEditor("First line\\\nsecond line")).toBe("First line  \nsecond line");
    expect(throughTheEditor("First line  \nsecond line")).toBe("First line  \nsecond line");
  });

  it("leaves no white space at the end of a line that is not a line break", () => {
    const source = "- One\n\n    Still one.\n\n- Two\n\n> A quote.\n>\n> More.";

    for (const line of throughTheEditor(source).split("\n")) {
      expect(line).toBe(line.trimEnd());
    }
  });

  it.each(["-", "*", "+"])("keeps the %s bullet of the list it is rewriting", (bullet) => {
    const source = `${bullet} One\n${bullet} Two\n    ${bullet} Nested`;

    expect(throughTheEditor(source)).toBe(source);
  });

  it("keeps a list tight where its source was tight, and loose where it was loose", () => {
    expect(throughTheEditor("- One\n- Two")).toBe("- One\n- Two");
    expect(throughTheEditor("- One\n\n- Two")).toBe("- One\n\n- Two");
  });

  it("writes every item loose when one holds two paragraphs", () => {
    // Readers decide tight or loose for a run of items, not for one item,
    // so a half-and-half list would read differently from how it looks.
    const list = written([
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [paragraph("One")] },
          { type: "listItem", content: [paragraph("Two"), paragraph("Still two.")] },
          { type: "listItem", content: [paragraph("Three")] },
        ],
      },
    ]);

    expect(list).toBe("- One\n\n- Two\n\n    Still two.\n\n- Three");
  });

  it("starts a new list with a hyphen, tight", () => {
    const list = written([
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [paragraph("One")] },
          { type: "listItem", content: [paragraph("Two")] },
        ],
      },
    ]);

    expect(list).toBe("- One\n- Two");
  });

  it("keeps a line break at the end of an item's first line", () => {
    const source = "- First line  \n    second line\n- Next";

    expect(throughTheEditor(source)).toBe(source);
    expect(structureOf(throughTheEditor(source))).toEqual(structureOf(source));
  });

  it("never writes an empty nested item as a heading underline", () => {
    // A bare marker under a line of text reads as "this line is a heading".
    const list = written([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              paragraph("Parent"),
              {
                type: "bulletList",
                content: [{ type: "listItem", content: [{ type: "paragraph" }] }],
              },
            ],
          },
        ],
      },
    ]);

    expect(list).toBe("- Parent\n    - &nbsp;");
    expect(JSON.stringify(structureOf(list))).not.toContain('"heading"');
  });

  it("writes an empty item of a top-level list as its marker and a space", () => {
    // No form of an empty item is read the same by every reader of the
    // file. This is the form the library has always written: the checks
    // on a save are what catch it, not the writer.
    const list = written([
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [paragraph("One")] },
          { type: "listItem", content: [{ type: "paragraph" }] },
        ],
      },
    ]);

    expect(list).toBe("- One\n- ");
  });

  it("numbers a list from 1 when its start is not a number", () => {
    const list = written([
      {
        type: "orderedList",
        attrs: { start: Number.NaN },
        content: [{ type: "listItem", content: [paragraph("One")] }],
      },
    ]);

    expect(list).toBe("1. One");
  });

  it("keeps the reading of a deeply indented line that looks like a list item", () => {
    const source = "- Parent\n          - not a nested item";

    expect(structureOf(throughTheEditor(source))).toEqual(structureOf(source));
  });

  it("numbers a list from the number its source started at", () => {
    expect(throughTheEditor("3. Three\n4. Four")).toBe("3. Three\n4. Four");
  });

  it.each([
    ["1) Check the NHS number", "1\\) Check the NHS number"],
    ["12. Twelve", "12\\. Twelve"],
    ["#1 priority", "\\#1 priority"],
    ["- not a bullet", "\\- not a bullet"],
    ["+ not a bullet", "\\+ not a bullet"],
    ["---", "\\---"],
    ["??? Help me", "&#63;?? Help me"],
    ["??? I have no idea what to do here ???", "&#63;?? I have no idea what to do here ???"],
    ['??? note "Details"', '&#63;?? note "Details"'],
    ["!!! Stop", "&#33;!! Stop"],
    ["===", "&#61;=="],
    ["=", "&#61;"],
    ['=== "A tab"', '&#61;== "A tab"'],
  ])("writes %j so it reads back as the same words", (typed, stored) => {
    expect(written([paragraph(typed)])).toBe(stored);
    expect(throughTheEditor(stored)).toBe(stored);
    expect(editor?.getJSON().content).toEqual([paragraph(typed)]);
  });

  it.each([
    ["Approved by the board {: .hidden }", "Approved by the board \\{: .hidden }"],
    ["Dear {{ name }},", "Dear \\{\\{ name }},"],
    ["See {#scope}", "See \\{#scope}"],
  ])(
    "writes the curly brackets in %j escaped, so every reader shows them as typed",
    (typed, stored) => {
      expect(written([paragraph(typed)])).toBe(stored);
      expect(throughTheEditor(stored)).toBe(stored);
      expect(editor?.getJSON().content).toEqual([paragraph(typed)]);
    },
  );

  it("escapes a curly bracket in a heading and in a link's words, never in its address", () => {
    expect(throughTheEditor("## Scope {#scope}")).toBe("## Scope \\{#scope}");
    expect(throughTheEditor("[The {plan}](https://example.org/{plan})")).toBe(
      "[The \\{plan}](https://example.org/{plan})",
    );
  });

  it("leaves curly brackets in code as typed, since code is never escaped", () => {
    const source = "Use `{: .hidden }` to hide a line.\n\n```\n{: .hidden }\n```";

    expect(throughTheEditor(source)).toBe(source);
  });

  it.each([
    ["~small~", "&#126;small&#126;"],
    ["Room 7~8", "Room 7&#126;8"],
    ["A backslash and a tilde: \\~", "A backslash and a tilde: \\\\&#126;"],
  ])(
    "writes each tilde in %j as a character reference, which every reader shows as typed",
    (typed, stored) => {
      expect(written([paragraph(typed)])).toBe(stored);
      expect(throughTheEditor(stored)).toBe(stored);
      expect(editor?.getJSON().content).toEqual([paragraph(typed)]);
    },
  );

  it("leaves a tilde in code as typed, since code is never escaped", () => {
    const source = "Use `~small~` for small text.\n\n```\n~small~\n```";

    expect(throughTheEditor(source)).toBe(source);
  });

  /**
   * Python-Markdown, which Turva and the PDF read with, escapes fewer
   * characters than the editor's reader does. An escape outside its list
   * shows its backslash there, so the editor must write none: a library
   * update that starts to escape another character fails here.
   */
  it("writes a backslash only before a character every reader escapes", () => {
    const shared: unknown = JSON.parse(
      readFileSync(path.resolve(__dirname, "fixtures/escaped-characters.json"), "utf8"),
    );
    const accepted = Array.isArray(shared)
      ? shared.filter((each): each is string => typeof each === "string")
      : [];
    const everyPunctuation = Array.from({ length: 127 - 33 }, (_, index) =>
      String.fromCharCode(33 + index),
    )
      .filter((character) => /[^\w]/.test(character))
      .join(" ");

    const stored = written([paragraph(`Words ${everyPunctuation} end`)]);
    const escaped = [...stored.matchAll(/\\(.)/g)].flatMap((match) => match[1] ?? []);

    expect(accepted).toHaveLength(17);
    expect(escaped.length).toBeGreaterThan(0);
    expect(escaped.filter((character) => !accepted.includes(character))).toEqual([]);
  });

  it.each([
    ["1) ", "1. "],
    ["3) ", "3. "],
  ])("starts a numbered list when %j is typed, as %j does", (bracket, fullStop) => {
    const withAFullStop = typed(`${fullStop}Check the NHS number`);
    const withABracket = typed(`${bracket}Check the NHS number`);

    expect(withABracket[0]?.type).toBe("orderedList");
    expect(withABracket).toEqual(withAFullStop);
  });

  it("writes a list started with a bracket with full stops, the form every reader takes for a list", () => {
    typed("1) Check the NHS number");

    expect(editor?.getMarkdown().trimEnd()).toBe("1. Check the NHS number");
  });

  it("starts no list for a number and a bracket in the middle of a line", () => {
    expect(typed("See step 1) above")).toEqual([paragraph("See step 1) above")]);
  });

  it.each(["-5 degrees", "1.5 mg twice a day", "Dose - 5 mg", "See #3", "2026 was busy"])(
    "leaves %j as it is, since no reader takes it for anything but words",
    (typed) => {
      expect(written([paragraph(typed)])).toBe(typed);
    },
  );
});

/**
 * Faults reported against the editor's Markdown support. Each sample
 * either comes through reading the same, or is recorded here as reading
 * differently, so the check that opens a document for editing locks it.
 */
describe("the editor's known faults", () => {
  it.each([
    ["an underscore inside a word", "The snake_case_name setting."],
    ["an ampersand", "The R&D team & the ward."],
    ["a comment", "Text.\n\n<!-- a note -->\n\nMore."],
    ["an escaped hash", "\\# not a heading"],
  ])("keeps the reading of %s", (_name, source) => {
    expect(structureOf(throughTheEditor(source))).toEqual(structureOf(source));
  });

  it.each([
    ["text that looks like a tag, which it drops", "Restart <pod-name> now."],
    ["a task list, which it rewrites", "- [ ] Check the dose"],
    ["an empty nested item, which it reads back as the text &nbsp;", "- Parent\n    - &nbsp;"],
  ])("changes the reading of %s", (_name, source) => {
    // If this fails, the fault is fixed: move the sample to the list above.
    expect(structureOf(throughTheEditor(source))).not.toEqual(structureOf(source));
  });

  it("shows a lettered line as text, as every reader of the file does", () => {
    // The library's own reader for numbered lists takes letters and Roman
    // numerals as list numbers. The editor does not use it.
    const source = "a. First\nb. Second\n\niv. Fourth";

    expect(throughTheEditor(source)).toBe(source);
    expect(editor?.getJSON().content?.map((node) => node.type)).toEqual([
      "paragraph",
      "paragraph",
    ]);
  });

  it("reads formatting in a numbered item inside another list", () => {
    const source = "- One\n    1. Two\n\n        Some `code` and **strong** text.";

    expect(throughTheEditor(source)).toBe(source);
  });

  it("does not start a list part way through a line", () => {
    const source = "Call (216) 555-1234 or 1. see the ward list.";

    expect(structureOf(throughTheEditor(source))).toEqual(structureOf(source));
    expect(editor?.getJSON().content?.map((node) => node.type)).toEqual(["paragraph"]);
  });

  it("escapes text nobody touched, without changing how it reads", () => {
    const source = "The snake_case_name setting.";

    expect(throughTheEditor(source)).toBe("The snake\\_case\\_name setting.");
    expect(throughTheEditor(throughTheEditor(source))).toBe(throughTheEditor(source));
  });
});

/** What each of the editor's blocks reads as, in `structureOf()`. */
const KIND_READ: Record<string, string> = {
  paragraph: "paragraph",
  heading: "heading",
  bulletList: "list",
  orderedList: "list",
  blockquote: "quote",
  codeBlock: "code",
  table: "table",
  horizontalRule: "rule",
};

describe("a document built from the editor's own nodes", () => {
  it("is written the same a second time, and reads the same", () => {
    // Write, read and write again. A fault that grows on every save shows
    // here as a second writing that differs from the first.
    fc.assert(
      fc.property(generatedDocument, (content) => {
        const first = written(content);
        const second = throughTheEditor(first);

        expect(second).toBe(first);
        // The written text reads as the blocks that were built, in order:
        // none joined to its neighbour, split in two or read as another kind.
        expect(structureOf(first).map((node) => node.type)).toEqual(
          content.map((node) => KIND_READ[node.type ?? ""]),
        );
        expect(first).not.toContain("\t");
        expect(first).not.toMatch(/\n\n\n/);
      }),
      { numRuns: 200 },
    );
  }, 60_000);
});
