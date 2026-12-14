/**
 * The editor's reading of a document, against the server's.
 *
 * The corpus in `fixtures/` holds each sample beside the reading the
 * server recorded for it, with Python-Markdown, as a safety file's readers
 * use. These tests hold the editor's own reading to that record. Where the
 * two disagree, the disagreement is named here and never smoothed over:
 * the recorded reading is what the file means, so the fix is in what the
 * editor writes, or the content is locked.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { inertContent, structureOf, type StructureNode } from "./structure";

const CORPUS = path.resolve(__dirname, "fixtures");

/**
 * Samples the two readers read differently, and how. Each is real: the
 * same bytes mean one thing in the editor and another to a reader of the
 * file. A block like these is locked when a document opens, by proof, not
 * by this list. The list only keeps the test honest about which they are.
 */
const READ_DIFFERENTLY: Record<string, string> = {
  "samples/list-starting-above-one":
    "The editor numbers the list from 3. The file's readers number every list from 1.",
  "samples/strong-and-emphasis-together":
    "The editor reads *** as emphasis holding strong text. The file's readers read strong text holding emphasis.",
  "samples/list-nested-by-two-spaces":
    "The editor nests a list on two spaces. The file's readers need four, and show it flat.",
  "samples/task-list":
    "The editor reads [ ] as a tick box. Turva's reader shows the brackets as text.",
};

function samples(): string[] {
  return ["samples", "templates", "demo"].flatMap((folder) =>
    readdirSync(path.join(CORPUS, folder))
      .filter((name) => name.endsWith(".md"))
      .map((name) => `${folder}/${name.slice(0, -".md".length)}`)
      .sort(),
  );
}

function source(sample: string): string {
  return readFileSync(path.join(CORPUS, `${sample}.md`), "utf8");
}

function recorded(sample: string): StructureNode[] {
  const parsed: unknown = JSON.parse(readFileSync(path.join(CORPUS, `${sample}.json`), "utf8"));

  if (!Array.isArray(parsed)) throw new Error(`${sample}.json is not a list of nodes`);

  return parsed as StructureNode[];
}

/** The first paragraph of a reading, for a test about text inside one. */
function inParagraph(markdown: string): unknown {
  return structureOf(markdown)[0]?.["children"];
}

describe("the editor's reading of the corpus", () => {
  const agreed = samples().filter((sample) => !(sample in READ_DIFFERENTLY));

  it("covers the samples, the templates and the demo", () => {
    expect(samples().length).toBeGreaterThanOrEqual(20);
    expect(agreed.length).toBe(samples().length - Object.keys(READ_DIFFERENTLY).length);
  });

  it.each(agreed)("reads %s as the server recorded it", (sample) => {
    expect(structureOf(source(sample))).toEqual(recorded(sample));
  });

  it.each(Object.keys(READ_DIFFERENTLY))("reads %s differently from the server", (sample) => {
    // If this fails, the two readers now agree: take the sample off the list.
    expect(structureOf(source(sample))).not.toEqual(recorded(sample));
  });

  it("numbers a list from where its source starts, which the server does not", () => {
    const sample = "samples/list-starting-above-one";

    expect(structureOf(source(sample))[0]?.["start"]).toBe(3);
    expect(recorded(sample)[0]?.["start"]).toBe(1);
  });
});

describe("structureOf", () => {
  it("nests a list indented two spaces, which the file's readers do not", () => {
    // The case that made structure the thing compared. The editor nests
    // this. Python-Markdown needs four spaces, and shows two items.
    const [twoSpaces] = structureOf("- Parent\n  - Child\n");
    const [fourSpaces] = structureOf("- Parent\n    - Child\n");

    expect(twoSpaces).toEqual(fourSpaces);
    expect(twoSpaces?.["items"]).toHaveLength(1);
  });

  it("reads a callout as the file's readers do, not as a code sample", () => {
    const [note] = structureOf('!!! note "Check the dose"\n    Before every clinic.\n');

    expect(note).toEqual({
      type: "admonition",
      kind: "note",
      collapsible: false,
      open: false,
      title: [{ type: "text", text: "Check the dose" }],
      children: [
        { type: "paragraph", children: [{ type: "text", text: "Before every clinic." }] },
      ],
    });
  });

  it.each([
    [
      "with no title, titled by its type",
      "??? WARNING\n    Body.\n",
      "warning",
      "Warning",
      false,
    ],
    ["open at first", '???+ tip "Open me"\n    Body.\n', "tip", "Open me", true],
  ])("reads a collapsible callout %s", (_what, text, kind, title, open) => {
    const [note] = structureOf(text);

    expect(note).toMatchObject({ type: "admonition", kind, collapsible: true, open });
    expect(note?.["title"]).toEqual([{ type: "text", text: title }]);
  });

  it("ends a callout at the first line that is not indented, as the site does", () => {
    const reading = structureOf('!!! note "T"\n    a\n\n    b\n\nAfter.\n');

    expect(reading.map((node) => node.type)).toEqual(["admonition", "paragraph"]);
    expect(reading[0]?.["children"]).toHaveLength(2);
  });

  it("gives a heading its level and the identifier the published page gives it", () => {
    const headings = structureOf("## 1. Scope & *aims*\n\n### Review\n\n## Review\n");

    expect(headings.map((node) => [node["level"], node["id"]])).toEqual([
      [2, "1-scope-aims"],
      [3, "review"],
      [2, "review_1"],
    ]);
  });

  it("folds white space in text as a browser does", () => {
    expect(structureOf("Some   text\nover two lines,   with *emphasis* .\n")).toEqual(
      structureOf("Some text over two lines, with *emphasis* .\n"),
    );
  });

  it("never folds a non-breaking space into an ordinary one", () => {
    expect(structureOf("Take 5\u00a0mg daily.")).not.toEqual(structureOf("Take 5 mg daily."));
  });

  it("keeps white space inside code exactly", () => {
    const [block] = structureOf("```\nif x:\n    return  1\n```\n");

    expect(block).toEqual({ type: "code", language: null, text: "if x:\n    return  1" });
    expect(structureOf("`a  b`")).not.toEqual(structureOf("`a b`"));
  });

  it("keeps a space at the inner edge of a link, which a browser draws", () => {
    expect(structureOf("See [the plan ](https://example.org/plan)today.")).not.toEqual(
      structureOf("See [the plan](https://example.org/plan)today."),
    );
    expect(structureOf("See<span> the plan </span>today.")).not.toEqual(
      structureOf("See<span>the plan</span>today."),
    );
  });

  it("still drops a space at the edge of a block", () => {
    expect(structureOf("<div> Inside. </div>")).toEqual(structureOf("<div>Inside.</div>"));
    expect(structureOf("| a   |\n| --- |\n|  1  |\n")).toEqual(
      structureOf("| a |\n| - |\n| 1 |\n"),
    );
  });

  it("keeps a space beside inline content", () => {
    expect(structureOf("*a* *b*")).not.toEqual(structureOf("*a**b*"));
  });

  it("keeps a comment, and its exact body", () => {
    const [comment] = structureOf("<!-- Replace before sign-off. -->\n\nText.\n");

    expect(comment).toEqual({ type: "comment", text: " Replace before sign-off. " });
    expect(structureOf("<!-- one -->")).not.toEqual(structureOf("<!-- two -->"));
  });

  it("gives a link its address and its title", () => {
    expect(inParagraph('[the plan](https://example.org/plan "The plan")')).toEqual([
      {
        type: "link",
        href: "https://example.org/plan",
        title: "The plan",
        children: [{ type: "text", text: "the plan" }],
      },
    ]);
  });

  it("gives a table its alignment, rows and columns", () => {
    const [table] = structureOf("| a | b |\n| :-- | --: |\n| 1 | 2 |\n| 3 | 4 |\n");

    expect(table?.["align"]).toEqual(["left", "right"]);
    expect(table?.["header"]).toHaveLength(2);
    expect(table?.["rows"]).toHaveLength(2);
  });

  it("keeps HTML it has no plain form for whole, attributes and all", () => {
    const [element] = structureOf('<div class="wide note" data-step="2">Inside.</div>');

    expect(element).toEqual({
      type: "element",
      tag: "div",
      attrs: { class: ["wide", "note"], "data-step": "2" },
      children: [{ type: "text", text: "Inside." }],
    });
  });

  it("never reads a styled paragraph as a plain one", () => {
    // A struck-through approval must not compare equal to an approval.
    expect(structureOf('<p style="text-decoration: line-through">Approved.</p>')).not.toEqual(
      structureOf("Approved."),
    );
  });

  it("reads struck-through text as something the file's readers have no plain form for", () => {
    expect(JSON.stringify(inParagraph("The ~~old~~ dose."))).toContain('"tag":"del"');
  });

  it("reads the source in a document of its own, where nothing runs or loads", () => {
    // The canary: HTML put into an element of the page itself would load
    // an image's address and run its error handler. A template's content
    // belongs to a separate document with no window, so nothing can.
    const held = inertContent('<img src="https://example.org/x" onerror="window.ran = true">');

    expect(held.ownerDocument).not.toBe(document);
    expect(held.ownerDocument.defaultView).toBeNull();
    expect(held.querySelector("img")).not.toBeNull();
    expect(document.querySelector("img")).toBeNull();
  });

  it("refuses a document with too many parts to read", () => {
    expect(() => structureOf("Text.\n\n".repeat(10_001))).toThrow(
      /too large or too deeply nested/,
    );
  });

  it("refuses a document nested too deeply to read", () => {
    expect(() => structureOf("> ".repeat(60) + "Deep.")).toThrow(
      /too large or too deeply nested/,
    );
  });
});
