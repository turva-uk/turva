/**
 * When two readings show a person the same thing.
 *
 * `sameReading` compares readings in a normal form. These tests pin both
 * sides of that: what it must treat as the same, because nobody could see
 * a difference, and what it must never treat as the same.
 */

import { describe, expect, it } from "vitest";
import { normalised, sameReading, structureOf, type StructureNode } from "./structure";

function same(left: string, right: string): boolean {
  return sameReading(structureOf(left), structureOf(right));
}

describe("readings that show the same thing", () => {
  it("does not mind which way round strong text and emphasis nest", () => {
    const strongOutside: StructureNode[] = [
      {
        type: "paragraph",
        children: [
          { type: "strong", children: [{ type: "emphasis", children: [text("both")] }] },
        ],
      },
    ];
    const emphasisOutside: StructureNode[] = [
      {
        type: "paragraph",
        children: [
          { type: "emphasis", children: [{ type: "strong", children: [text("both")] }] },
        ],
      },
    ];

    expect(sameReading(strongOutside, emphasisOutside)).toBe(true);
  });

  it("does not mind a heading's identifier, which follows from its words", () => {
    const [heading] = structureOf("## Review");

    expect(sameReading([{ ...heading, type: "heading", id: "review_1" }], [heading!])).toBe(
      true,
    );
  });

  it("does not mind how formatting is split into pieces", () => {
    const paragraphOf = (...children: StructureNode[]): StructureNode[] => [
      { type: "paragraph", children },
    ];
    const strong = (value: string): StructureNode => ({
      type: "strong",
      children: [text(value)],
    });

    expect(
      sameReading(paragraphOf(strong("one"), strong("two")), paragraphOf(strong("onetwo"))),
    ).toBe(true);
    expect(
      sameReading(paragraphOf(strong("one"), text("two")), paragraphOf(strong("onetwo"))),
    ).toBe(false);
  });

  it("does not mind whether a line break sits inside the formatting or beside it", () => {
    expect(same("**One  \nTwo**", "**One**  \n**Two**")).toBe(true);
    expect(same("**One  \nTwo**", "**One** **Two**")).toBe(false);
  });

  it("counts a space once where two readings put it on either side of an edge", () => {
    // "a" then a link that starts with a space, against "a " then the link:
    // a browser draws one space either way.
    expect(
      same(
        "See [ the plan](https://example.org/plan).",
        "See [the plan](https://example.org/plan).",
      ),
    ).toBe(true);
  });

  it("does not mind how the source is wrapped over lines", () => {
    expect(same("One line\nand the next.", "One line and the next.")).toBe(true);
  });
});

describe("readings that show something different", () => {
  it.each([
    ["a word", "Take 5 mg daily.", "Take 50 mg daily."],
    [
      "a space inside a link",
      "See [the plan ](https://e.org/p)today.",
      "See [the plan](https://e.org/p)today.",
    ],
    ["a space between words", "the plan today", "the plantoday"],
    ["a non-breaking space", "5 mg", "5 mg"],
    ["what is strong", "**Do not** give it.", "Do not give it."],
    ["where the strong text ends", "**Do not** give it.", "**Do not give** it."],
    ["what is emphasised", "*Do not* give it.", "Do not give it."],
    ["where a link goes", "[plan](https://example.org/a)", "[plan](https://example.org/b)"],
    [
      "a link's title",
      '[plan](https://example.org/a "One")',
      '[plan](https://example.org/a "Two")',
    ],
    [
      "what the link covers",
      "[the plan](https://e.org/p) today",
      "[the plan today](https://e.org/p)",
    ],
    ["code or text", "Run `rm -rf` now.", "Run rm -rf now."],
    ["a space inside code", "`a  b`", "`a b`"],
    ["a line break", "One  \ntwo", "One two"],
    ["a heading's level", "## Scope", "### Scope"],
    ["a heading or a paragraph", "## Scope", "Scope"],
    ["the order of two blocks", "One.\n\nTwo.", "Two.\n\nOne."],
    ["one paragraph or two", "One.\n\nTwo.", "One. Two."],
    ["a list's items", "- a\n- b", "- a b"],
    ["bullets or numbers", "- a\n- b", "1. a\n2. b"],
    ["how deep an item sits", "- a\n    - b", "- a\n- b"],
    ["items spaced apart", "- a\n\n- b", "- a\n- b"],
    ["where a list starts", "1. a\n2. b", "3. a\n4. b"],
    ["a table's cell", "| a | b |\n| - | - |\n| 1 | 2 |", "| a | b |\n| - | - |\n| 1 | 3 |"],
    ["a table's alignment", "| a |\n| :- |\n| 1 |", "| a |\n| -: |\n| 1 |"],
    ["a table's rows", "| a |\n| - |\n| 1 |\n| 2 |", "| a |\n| - |\n| 1 |"],
    ["a quote or a paragraph", "> Quoted.", "Quoted."],
    ["a code block's text", "```\na  b\n```", "```\na b\n```"],
    ["a code block's language", "```python\nx\n```", "```text\nx\n```"],
    ["a comment's body", "<!-- one -->", "<!-- two -->"],
    ["a comment being there", "Text.\n\n<!-- note -->", "Text."],
    ["a rule", "One.\n\n---\n\nTwo.", "One.\n\nTwo."],
  ])("never treats %s as nothing", (_what, left, right) => {
    expect(same(left, right)).toBe(false);
    expect(same(left, left)).toBe(true);
  });

  it("gives the same normal form however often it is applied", () => {
    const reading = structureOf(
      "A **bold [link ](https://e.org)** and `code`.\n\n- one\n- two\n",
    );

    expect(normalised(normalised(reading))).toEqual(normalised(reading));
  });
});

function text(value: string): StructureNode {
  return { type: "text", text: value };
}
