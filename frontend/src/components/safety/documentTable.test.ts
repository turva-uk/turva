/**
 * Which document tables `DataTable` may show: only those it shows exactly.
 */

import { describe, expect, it } from "vitest";

import type { DocumentNode } from "@/lib/safety";

import { readDocumentTable } from "./documentTable";

type Attrs = Extract<DocumentNode, { type: "element" }>["attrs"];

const text = (value: string): DocumentNode => ({ type: "text", text: value });

const element = (tag: string, children: DocumentNode[], attrs?: Attrs): DocumentNode => ({
  type: "element",
  tag,
  children,
  ...(attrs ? { attrs } : {}),
});

const row = (tag: "th" | "td", ...cells: DocumentNode[][]) =>
  element(
    "tr",
    cells.map((cell) => element(tag, cell)),
  );

const HEAD = element("thead", [row("th", [text("ID")], [text("Hazard")])]);
const BODY = element("tbody", [row("td", [text("HAZ-001")], [text("A reading is missed")])]);

const link = (id: string): DocumentNode => ({
  type: "anchor",
  fragment: id.toLowerCase(),
  children: [text(id)],
});

describe("readDocumentTable", () => {
  it("reads the headings and the rows, in order", () => {
    const second = row("td", [text("HAZ-002")], [element("strong", [text("Wrong patient")])]);
    const table = readDocumentTable(
      element("table", [HEAD, element("tbody", [...(children(BODY) ?? []), second])]),
    );

    expect(table?.headers).toEqual(["ID", "Hazard"]);
    expect(table?.rows).toEqual([
      [[text("HAZ-001")], [text("A reading is missed")]],
      [[text("HAZ-002")], [element("strong", [text("Wrong patient")])]],
    ]);
    expect(table?.targets).toBeNull();
  });

  it.each<[string, DocumentNode[]]>([
    ["a blank header", [element("thead", [row("th", [], [text(" ")])]), BODY]],
    ["no header", [BODY]],
  ])("reads a table of labels and values with %s as having no headings", (_name, parts) => {
    expect(readDocumentTable(element("table", parts))?.headers).toBeNull();
  });

  it.each<[string, DocumentNode]>([
    ["something that is not a table", element("p", [text("Words")])],
    ["no body", element("table", [HEAD])],
    ["no rows", element("table", [HEAD, element("tbody", [])])],
    ["a footer", element("table", [HEAD, BODY, element("tfoot", [])])],
    ["a second body", element("table", [HEAD, BODY, BODY])],
    ["a caption", element("table", [element("caption", [text("Log")]), HEAD, BODY])],
    ["two header rows", element("table", [element("thead", [...twice(HEAD)]), BODY])],
    [
      "a formatted heading",
      element("table", [
        element("thead", [row("th", [element("strong", [text("ID")])], [text("Hazard")])]),
        BODY,
      ]),
    ],
    [
      "one heading left blank",
      element("table", [element("thead", [row("th", [text("ID")], [])]), BODY]),
    ],
    [
      "a heading marked as not shown",
      element("table", [
        element("thead", [row("th", [{ type: "unsupported", description: "x" }], [])]),
        BODY,
      ]),
    ],
    [
      "fewer headings than cells",
      element("table", [element("thead", [row("th", [text("ID")])]), BODY]),
    ],
    [
      "rows of different lengths",
      element("table", [
        HEAD,
        element("tbody", [...(children(BODY) ?? []), row("td", [text("One")])]),
      ]),
    ],
    [
      "three columns and no headings",
      element("table", [element("tbody", [row("td", [], [], [])])]),
    ],
    ["a row heading in the body", withCell(element("th", [text("HAZ-001")]))],
    ["a cell across columns", withCell(element("td", [text("x")], { colspan: 2 }))],
    ["a cell across rows", withCell(element("td", [text("x")], { rowspan: 2 }))],
    ["a centred cell", withCell(element("td", [text("x")], { align: "center" }))],
    ["a cell aligned right", withCell(element("td", [text("x")], { align: "right" }))],
    ["a list in a cell", withCell(element("td", [element("ul", [])]))],
    ["a paragraph in a cell", withCell(element("td", [element("p", [text("x")])]))],
    ["an unknown tag in a cell", withCell(element("td", [element("script", [])]))],
    [
      "a paragraph inside a link in a cell",
      withCell(
        element("td", [
          { type: "anchor", fragment: "x", children: [element("p", [text("x")])] },
        ]),
      ),
    ],
  ])("leaves %s as it is", (_name, node) => {
    expect(readDocumentTable(node)).toBeNull();
  });

  it("finds where each row leads when every first cell is only a link to a section", () => {
    const table = readDocumentTable(
      element("table", [
        HEAD,
        element("tbody", [
          row("td", [link("HAZ-001")], [text("One")]),
          row("td", [link("HAZ-002")], [text("Two")]),
        ]),
      ]),
    );

    expect(table?.targets).toEqual([
      { fragment: "haz-001", label: "HAZ-001" },
      { fragment: "haz-002", label: "HAZ-002" },
    ]);
  });

  it.each<[string, DocumentNode[]]>([
    ["plain text", [text("HAZ-002")]],
    ["a link and more words", [link("HAZ-002"), text(" (closed)")]],
    ["a link to another document", [{ type: "document", document: "overview", children: [] }]],
    ["an external link", [{ type: "external", href: "https://example.org", children: [] }]],
    ["a link with formatted words", [{ ...link("HAZ-002"), children: [element("em", [])] }]],
    ["a link with no words", [{ ...link("HAZ-002"), children: [] }]],
  ] as [string, DocumentNode[]][])(
    "keeps every row's link when one first cell is %s",
    (_name, cell) => {
      const table = readDocumentTable(
        element("table", [
          HEAD,
          element("tbody", [
            row("td", [link("HAZ-001")], [text("One")]),
            row("td", cell, [text("Two")]),
          ]),
        ]),
      );

      expect(table).not.toBeNull();
      expect(table?.targets).toBeNull();
    },
  );
});

function children(node: DocumentNode): DocumentNode[] | undefined {
  return node.type === "element" ? node.children : undefined;
}

function twice(node: DocumentNode): DocumentNode[] {
  return [...(children(node) ?? []), ...(children(node) ?? [])];
}

/** A table whose one row starts with `cell`. */
function withCell(cell: DocumentNode): DocumentNode {
  return element("table", [
    HEAD,
    element("tbody", [element("tr", [cell, element("td", [text("Last")])])]),
  ]);
}
