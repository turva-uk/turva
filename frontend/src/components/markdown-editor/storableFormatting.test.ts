/**
 * The editor moves formatting, as it is made, to where Markdown can store it.
 */

import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { markdownEditorExtensions } from "./extensions";
import { settleFormatting } from "./storableFormatting";

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

function opened(markdown: string): Editor {
  editor = new Editor({
    extensions: markdownEditorExtensions({ marks: true }),
    content: markdown,
    contentType: "markdown",
  });

  return editor;
}

/** Select a stretch of the first paragraph's text, by character, and format it. */
function format(current: Editor, from: number, to: number, mark: string): string {
  current.commands.setTextSelection({ from: from + 1, to: to + 1 });
  current.commands.setMark(mark);

  return current.getMarkdown();
}

describe("formatting a person makes", () => {
  it("never starts or ends on a space", () => {
    expect(format(opened("dose check"), 0, 5, "bold")).toBe("**dose** check");
    expect(format(opened("dose check"), 4, 10, "underline")).toBe("dose ^^check^^");
  });

  it("takes in a whole word where it could not stop inside it", () => {
    // Bold cannot close after the hyphen with a letter next.
    expect(format(opened("Walk-through check"), 0, 5, "bold")).toBe("**Walk-through** check");
    // Underline cannot stop between two letters.
    expect(format(opened("Walkthrough check"), 0, 4, "underline")).toBe(
      "^^Walkthrough^^ check",
    );
  });

  it("stays where Markdown can stop it inside a word", () => {
    expect(format(opened("Walk-through check"), 5, 12, "underline")).toBe(
      "Walk-^^through^^ check",
    );
    expect(format(opened("Walkthrough check"), 0, 4, "bold")).toBe("**Walk**through check");
    expect(format(opened("(review) check"), 1, 7, "bold")).toBe("(**review**) check");
  });

  it("leaves a space plain between words formatted differently", () => {
    const current = opened("dose check");

    format(current, 0, 4, "underline");

    expect(format(current, 5, 10, "strike")).toBe("^^dose^^ ~~check~~");
  });

  it("leaves a space plain between words formatted alike one by one", () => {
    const current = opened("dose check");

    format(current, 0, 4, "underline");

    expect(format(current, 5, 10, "underline")).toBe("^^dose^^ ^^check^^");
  });

  it("formats a space whole where the words either side are formatted alike", () => {
    const current = opened("dose check");

    format(current, 0, 10, "bold");
    format(current, 0, 4, "italic");

    expect(format(current, 5, 10, "italic")).toBe("***dose check***");
  });

  it("keeps italic inside bold words where Markdown can write it", () => {
    const current = opened("Walkthrough check");

    format(current, 0, 11, "bold");

    expect(format(current, 0, 4, "italic")).toBe("***Walk*through** check");
  });

  it("takes in a whole word where Markdown cannot write the formatting inside it", () => {
    const current = opened("Walk-through check");

    format(current, 0, 12, "bold");
    format(current, 0, 1, "italic");

    expect(format(current, 6, 7, "italic")).toBe("***Walk-through*** check");
  });
});

describe("formatting read from a stored part", () => {
  it.each([
    "**Walk**through and ^^dose^^ ^^check^^.",
    "Walk-^^through^^ and (**review**).",
    "**Walk-through ^^check^^ fictional**, deployed.",
    "^^~~check~~^^ and *~~withdrawn~~ yet*.",
    "^^the **dose** check^^ and [the plan](https://example.org/plan) and `code here`.",
  ])("is left as stored: %s", (markdown) => {
    const current = opened(markdown);

    settleFormatting(current);

    expect(current.getMarkdown()).toBe(markdown);
  });
});

describe("a document being edited", () => {
  it("leaves the lines nobody changed as they were", () => {
    const current = opened(
      "[ the plan ](https://example.org/plan) as stored.\n\nThe dose check",
    );
    const before = current.getJSON().content?.[0];
    const second = current.state.doc.child(0).nodeSize + 1;

    // Visit the first line, then format a word in the second and leave.
    current.commands.setTextSelection(3);
    current.commands.setTextSelection({ from: second + 4, to: second + 8 });
    current.commands.setMark("bold");
    settleFormatting(current);

    expect(current.getJSON().content?.[0]).toEqual(before);
    expect(current.getMarkdown()).toContain("The **dose** check");
  });

  it("keeps an underline across a sentence with one word made bold", () => {
    const current = opened("the dose check");

    format(current, 0, 14, "underline");

    expect(format(current, 4, 8, "bold")).toBe("^^the **dose** check^^");
  });
});

describe("formatting a person is still typing", () => {
  it("goes on across a space while the person types on", () => {
    const current = opened("");

    current.commands.focus();
    current.commands.setMark("bold");
    current.commands.insertContent("very ");
    current.commands.insertContent("important");

    expect(current.getMarkdown()).toBe("**very important**");
  });

  it("is settled when the editor loses focus", () => {
    const current = opened("");

    current.commands.focus();
    current.commands.setMark("bold");
    current.commands.insertContent("very ");
    settleFormatting(current);

    expect(current.getMarkdown()).toBe("**very** ");
  });
});
