/**
 * Pasting formatted content: what the allowlist keeps, what it leaves out,
 * and that what it keeps saves through every check a typed block passes.
 * The clipboard HTML here is fictional, shaped as Word on the desktop,
 * Word on the web and Google Docs put it on the clipboard.
 */

import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { buildSave } from "./blocks";
import { SAMPLE_WORD_CLIPBOARD } from "./sampleDocument";
import { pastedFromHtml, pasteNotice } from "./wordPaste";

function paste(html: string): NonNullable<ReturnType<typeof pastedFromHtml>> {
  const pasted = pastedFromHtml(html);

  if (!pasted) throw new Error("Nothing was pasted");

  return pasted;
}

function text(words: string, marks?: JSONContent["marks"]): JSONContent {
  return marks ? { type: "text", text: words, marks } : { type: "text", text: words };
}

function paragraph(...content: JSONContent[]): JSONContent {
  return { type: "paragraph", content };
}

function item(...content: JSONContent[]): JSONContent {
  return { type: "listItem", content };
}

describe("pasting from Word", () => {
  it("keeps a heading, bold and italic text, lists, a table and a link, in order", () => {
    expect(paste(SAMPLE_WORD_CLIPBOARD).content).toEqual([
      { type: "heading", attrs: { level: 2 }, content: [text("Hazard review")] },
      paragraph(
        text("The fictional ward uses "),
        text("two", [{ type: "bold" }]),
        text(" checks and "),
        text("one", [{ type: "italic" }]),
        text(" reminder."),
      ),
      {
        type: "bulletList",
        content: [
          item(paragraph(text("First check")), {
            type: "bulletList",
            content: [item(paragraph(text("A detail")))],
          }),
          item(paragraph(text("Second check"))),
        ],
      },
      {
        type: "orderedList",
        attrs: { start: 1 },
        content: [item(paragraph(text("Numbered step")))],
      },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableHeader", content: [paragraph(text("Hazard", [{ type: "bold" }]))] },
              { type: "tableHeader", content: [paragraph(text("Owner", [{ type: "bold" }]))] },
            ],
          },
          {
            type: "tableRow",
            content: [
              { type: "tableCell", content: [paragraph(text("Wrong dose"))] },
              { type: "tableCell", content: [paragraph(text("Fictional pharmacist"))] },
            ],
          },
        ],
      },
      paragraph(
        text("See "),
        text("the guide", [
          { type: "link", attrs: { href: "https://example.org/fictional-guide" } },
        ]),
        text("."),
      ),
    ]);
  });

  it("says what it kept and what it left out", () => {
    const pasted = paste(SAMPLE_WORD_CLIPBOARD);

    expect(pasted.leftOut).toEqual(["styles and fonts"]);
    expect(pasteNotice(pasted)).toBe(
      "Its headings, bold and italic text, lists, tables and links were kept. Review it before saving. Left out: styles and fonts.",
    );
  });

  it("keeps a list written as a list, as Word on the web writes one", () => {
    expect(
      paste("<ol><li><p>One</p></li><li><p>Two</p><ul><li>Inner</li></ul></li></ol>").content,
    ).toEqual([
      {
        type: "orderedList",
        attrs: { start: 1 },
        content: [
          item(paragraph(text("One"))),
          item(paragraph(text("Two")), {
            type: "bulletList",
            content: [item(paragraph(text("Inner")))],
          }),
        ],
      },
    ]);
  });

  it("reads bold from a style, and not the wrapper Google Docs marks as not bold", () => {
    const html =
      '<b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="font-weight:700">Owner</span> <span style="font-style:italic">today</span></p></b>';

    expect(paste(html).content).toEqual([
      paragraph(
        text("Owner", [{ type: "bold" }]),
        text(" "),
        text("today", [{ type: "italic" }]),
      ),
    ]);
  });

  it("keeps the space at the edge of bold text outside it, where Markdown can hold it", () => {
    expect(paste("<p>A <b>bold </b>word</p>").content).toEqual([
      paragraph(text("A "), text("bold", [{ type: "bold" }]), text(" word")),
    ]);
  });

  it("pastes a table with merged cells as its words, and says so", () => {
    const pasted = paste(
      '<table><tr><td colspan="2">Both</td></tr><tr><td>One</td><td>Two</td></tr></table>',
    );

    expect(pasted.content).toEqual([
      paragraph(text("Both")),
      paragraph(text("One")),
      paragraph(text("Two")),
    ]);
    expect(pasted.leftOut).toEqual(["tables with merged cells, which were pasted as text"]);
  });

  it("gives a table with no heading row its first row as headings, and fills short rows", () => {
    const [table] = paste(
      "<table><tr><td>A</td><td>B</td></tr><tr><td>C</td></tr></table>",
    ).content;

    expect(table?.content?.[0]?.content?.map((cell) => cell.type)).toEqual([
      "tableHeader",
      "tableHeader",
    ]);
    expect(table?.content?.[1]?.content).toHaveLength(2);
  });
});

describe("what a paste leaves out", () => {
  it.each([
    [
      "an image",
      '<p>Before <img src="https://blocked.example.test/scan.png"> after.</p>',
      "images",
    ],
    [
      "a script",
      "<p>Before after.</p><script>window.pasted = true</script>",
      "scripts and embedded content",
    ],
    [
      "a javascript: link",
      '<p>Before <a href="javascript:alert(1)">after</a>.</p>',
      "links that were not web or email addresses",
    ],
    ["an inline style", '<p style="color:red">Before after.</p>', "styles and fonts"],
    ["a comment", "<p>Before <!-- a note --> after.</p>", "comments"],
  ])("leaves out %s, keeps the words round it, and says so", (_what, html, left) => {
    const pasted = paste(html);
    const shown = JSON.stringify(pasted.content);

    expect(pasted.leftOut).toEqual([left]);
    expect(shown).toContain("Before");
    expect(shown).not.toMatch(/script|javascript|color|blocked\.example/);
  });

  it("never runs or loads anything it reads: an event attribute is never fired", () => {
    const fired = { value: false };

    (window as unknown as { pastedEvent: () => void }).pastedEvent = () => {
      fired.value = true;
    };

    const pasted = paste(
      '<p onclick="pastedEvent()">Words</p><img src="x" onerror="pastedEvent()">',
    );

    expect(pasted.content).toEqual([paragraph(text("Words"))]);
    expect(JSON.stringify(pasted.content)).not.toContain("pastedEvent");
    expect(fired.value).toBe(false);
    expect(document.querySelector("img, script")).toBeNull();
  });

  it("takes out characters nobody can see, and says so", () => {
    const pasted = paste("<p>Give​ 5‮mg daily.</p>");

    expect(pasted.content).toEqual([paragraph(text("Give 5mg daily."))]);
    expect(pasted.removedInvisible).toEqual(["\u200b", "\u202e"]);
  });

  it("gives nothing for HTML with nothing the editor can show, so the plain text is pasted", () => {
    expect(pastedFromHtml('<img src="https://blocked.example.test/scan.png">')).toBeNull();
    expect(pastedFromHtml("<p>&nbsp;</p>")).toBeNull();
  });
});

describe("review: nothing changes meaning without the notice saying so", () => {
  it("names superscript and subscript, which would otherwise read as other numbers", () => {
    const pasted = paste("<p>Platelets 150 x 10<sup>9</sup>/L, CO<sub>2</sub> normal.</p>");

    expect(pasted.content).toEqual([paragraph(text("Platelets 150 x 109/L, CO2 normal."))]);
    expect(pasted.leftOut).toEqual(["superscript and subscript, pasted as ordinary text"]);
  });

  it.each([
    ["crossing out", "<p>Give <s>no</s> 5 mg.</p>"],
    ["a deletion tracked by Word", "<p>Give <del>no</del> 5 mg.</p>"],
  ])("names %s, whose words are pasted as ordinary text", (_what, html) => {
    expect(paste(html).leftOut).toEqual(["crossed-out text, pasted as ordinary text"]);
  });

  it.each([
    ["underlining", "<p>Read <u>this</u> first.</p>"],
    ["a quote", "<blockquote><p>Read this first.</p></blockquote>"],
    ["code", "<p>Run <code>check</code> first.</p>"],
  ])("names %s among the other formatting left out", (_what, html) => {
    expect(paste(html).leftOut).toEqual([
      "other formatting, such as underlining, quotes and code",
    ]);
  });

  it("puts a line break in a heading as a space, since a heading is one line in the file", () => {
    const pasted = paste("<h2>Hazard<br>review</h2>");

    expect(pasted.content).toEqual([
      { type: "heading", attrs: { level: 2 }, content: [text("Hazard review")] },
    ]);
    expect(
      buildSave([], { parts: pasted.content.map((content) => ({ content })) }),
    ).toHaveLength(1);
  });

  it("keeps bold, italic and a link from an element wrapped round whole paragraphs", () => {
    expect(
      paste(
        '<b><p>Bold</p></b><i><p>Leaning</p></i><a href="https://example.org/"><p>Linked</p></a>',
      ).content,
    ).toEqual([
      paragraph(text("Bold", [{ type: "bold" }])),
      paragraph(text("Leaning", [{ type: "italic" }])),
      paragraph(text("Linked", [{ type: "link", attrs: { href: "https://example.org/" } }])),
    ]);
  });

  it("keeps a table's caption, as a paragraph above it", () => {
    const [caption, table] = paste(
      "<table><caption>Owners</caption><tr><td>A</td></tr></table>",
    ).content;

    expect(caption).toEqual(paragraph(text("Owners")));
    expect(table?.type).toBe("table");
  });
});

describe("a pasted block saved", () => {
  it.each([
    ["Word on the desktop", SAMPLE_WORD_CLIPBOARD],
    ["a list written as a list", "<ul><li>One</li><li>Two<ol><li>Inner</li></ol></li></ul>"],
    [
      "Google Docs",
      '<b style="font-weight:normal;"><p><span style="font-weight:700">Owner</span> today</p></b>',
    ],
  ])("from %s passes every check a typed block passes", (_what, html) => {
    const parts = paste(html).content.map((content) => ({ content }));
    const entries = buildSave([], { parts });

    expect(entries).toHaveLength(parts.length);
    expect(entries.every((entry) => "text" in entry && "structure" in entry)).toBe(true);
  });
});
