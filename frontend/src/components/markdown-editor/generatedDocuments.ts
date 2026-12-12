/**
 * Documents built from the editor's own nodes, for tests that try many.
 *
 * Test code only: nothing in the app imports it.
 */

import { type JSONContent } from "@tiptap/core";
import fc from "fast-check";

export function paragraph(text: string): JSONContent {
  return { type: "paragraph", content: [{ type: "text", text }] };
}

const WORDS = fc.constantFrom(
  "dose",
  "review",
  "the clinic",
  "risk",
  "5 mg",
  "Dr Patel",
  "hazard log",
  "safe to use",
  "2026",
  "sign-off",
);
const SENTENCE = fc
  .array(WORDS, { minLength: 1, maxLength: 5 })
  .map((words) => words.join(" "));
const MARKS = fc.constantFrom<JSONContent["marks"]>(
  undefined,
  [{ type: "bold" }],
  [{ type: "italic" }],
  [{ type: "code" }],
  [{ type: "link", attrs: { href: "https://example.org/plan" } }],
);

/** Runs of text with one mark or none, each run a space apart. */
const INLINE = fc
  .array(fc.tuple(SENTENCE, MARKS), { minLength: 1, maxLength: 4 })
  .map((runs) =>
    runs.flatMap(([text, marks], index): JSONContent[] => [
      ...(index ? [{ type: "text", text: " and " }] : []),
      marks ? { type: "text", text, marks } : { type: "text", text },
    ]),
  );
const PARAGRAPH = INLINE.map((content): JSONContent => ({ type: "paragraph", content }));

function listOf(depth: number): fc.Arbitrary<JSONContent> {
  const nested =
    depth > 0 ? fc.option(listOf(depth - 1), { nil: undefined }) : fc.constant(undefined);
  const item = fc
    .tuple(PARAGRAPH, fc.option(PARAGRAPH, { nil: undefined }), nested)
    .map(([first, second, list]): JSONContent => ({
      type: "listItem",
      content: [first, ...(second ? [second] : []), ...(list ? [list] : [])],
    }));

  return fc
    .tuple(
      fc.constantFrom("bulletList", "orderedList"),
      fc.array(item, { minLength: 1, maxLength: 3 }),
    )
    .map(([type, content]): JSONContent => ({ type, content }));
}

const CELL = (type: string) =>
  SENTENCE.map((text): JSONContent => ({ type, content: [paragraph(text)] }));
const TABLE = fc
  .integer({ min: 1, max: 3 })
  .chain((columns) =>
    fc.tuple(
      fc.array(CELL("tableHeader"), { minLength: columns, maxLength: columns }),
      fc.array(fc.array(CELL("tableCell"), { minLength: columns, maxLength: columns }), {
        minLength: 1,
        maxLength: 3,
      }),
    ),
  )
  .map(([header, rows]): JSONContent => ({
    type: "table",
    content: [header, ...rows].map((content) => ({ type: "tableRow", content })),
  }));
const BLOCK = fc.oneof(
  PARAGRAPH,
  fc.tuple(fc.integer({ min: 1, max: 6 }), SENTENCE).map(([level, text]): JSONContent => ({
    type: "heading",
    attrs: { level },
    content: [{ type: "text", text }],
  })),
  listOf(2),
  fc
    .array(PARAGRAPH, { minLength: 1, maxLength: 2 })
    .map((content): JSONContent => ({ type: "blockquote", content })),
  fc.array(SENTENCE, { minLength: 1, maxLength: 3 }).map((lines): JSONContent => ({
    type: "codeBlock",
    content: [{ type: "text", text: lines.join("\n") }],
  })),
  TABLE,
  fc.constant<JSONContent>({ type: "horizontalRule" }),
);

/**
 * A document built from the editor's own nodes. Two lists or two quotes
 * side by side are kept apart by a paragraph: readers join neighbours of
 * the same kind into one, which is a fact about the file, not a fault in
 * the writer, and the server's check on each save is what catches it.
 */
export const generatedDocument = fc.array(BLOCK, { minLength: 1, maxLength: 5 }).map((blocks) =>
  blocks.flatMap((block, index): JSONContent[] => {
    const before = blocks[index - 1];
    const joins = (node: JSONContent | undefined) =>
      node?.type === "bulletList" ||
      node?.type === "orderedList" ||
      node?.type === "blockquote";

    return joins(before) && joins(block) ? [paragraph("Between."), block] : [block];
  }),
);
