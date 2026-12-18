import fs from "node:fs";
import path from "node:path";

/**
 * DocumentNodes Component Tests
 *
 * The page's tests drive this through the document route. These check the
 * renderer on its own: what it refuses to create, and what it marks.
 */

import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";

import type { DocumentNode, SafetyDocumentContent } from "@/lib/safety";
import { renderWithRouter } from "@/test/test-utils";
import { SAMPLE_DOCUMENT, SAMPLE_DOCUMENT_WITH_GAPS } from "@/test/safetyFile";

import DocumentNodes from "./DocumentNodes";
import classes from "./DocumentNodes.module.css";

function show(document: Partial<SafetyDocumentContent> = {}) {
  return renderWithRouter(
    <DocumentNodes document={{ ...SAMPLE_DOCUMENT, ...document }} slug="demo" />,
  );
}

const text = (value: string): DocumentNode => ({ type: "text", text: value });

describe("DocumentNodes", () => {
  it("draws the document's headings beneath the page's own h1", () => {
    show();

    const heading = screen.getByRole("heading", { name: "1. System" });
    expect(heading.tagName).toBe("H3");
    expect(heading).toHaveAttribute("id", "doc-system");
  });

  it("shows text that looks like HTML as text, creating nothing from it", () => {
    const { container } = show(SAMPLE_DOCUMENT_WITH_GAPS);

    expect(
      screen.getByText(/<img src=x onerror="alert\(1\)"> stays text\./),
    ).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
  });

  it("draws underlined and struck words as the site does", () => {
    const { container } = show({
      blocks: [
        {
          type: "element",
          tag: "p",
          children: [
            { type: "element", tag: "ins", children: [text("Checked")] },
            text(" and "),
            { type: "element", tag: "del", children: [text("withdrawn")] },
          ],
        },
      ],
    });

    expect(container.querySelector("ins")).toHaveTextContent("Checked");
    expect(container.querySelector("del")).toHaveTextContent("withdrawn");
  });

  it("refuses a tag outside the allowlist, saying so where it was", () => {
    const { container } = show({
      blocks: [
        { type: "element", tag: "script", children: [text("alert(1)")] },
        { type: "element", tag: "iframe", children: [] },
        { type: "element", tag: "style", children: [text("body { display: none }")] },
      ],
    });

    // Scoped to the document: Mantine's provider puts its own style tag
    // in the container.
    const rendered = container.querySelector(
      `.${classes.document ?? "missing-css-module-class"}`,
    );
    expect(rendered).not.toBeNull();
    expect(rendered?.querySelector("script, iframe, style")).toBeNull();
    expect(screen.getAllByRole("note")).toHaveLength(3);
    expect(screen.queryByText("alert(1)")).not.toBeInTheDocument();
  });

  it("follows only web and mail links, and marks them as external", () => {
    show({
      blocks: [
        { type: "external", href: "https://example.org/", children: [text("Safe")] },
        { type: "external", href: "javascript:alert(1)", children: [text("Unsafe")] },
      ],
    });

    const safe = screen.getByRole("link", { name: /Safe/ });
    expect(safe).toHaveAttribute("href", "https://example.org/");
    expect(safe).toHaveAttribute("rel", "noopener noreferrer nofollow");
    expect(safe).toHaveTextContent("(external link)");
    expect(screen.queryByRole("link", { name: /Unsafe/ })).not.toBeInTheDocument();
    expect(screen.getByText("Unsafe")).toBeInTheDocument();
  });

  it("links another document by its route, and refuses a key that is not one", () => {
    show({
      blocks: [
        {
          type: "document",
          document: "hazard-log",
          fragment: "open hazards",
          children: [text("Hazard log")],
        },
        { type: "document", document: "../members", children: [text("Members")] },
      ],
    });

    expect(screen.getByRole("link", { name: "Hazard log" })).toHaveAttribute(
      "href",
      "/safety-files/demo/documents/hazard-log/#doc-open%20hazards",
    );
    expect(screen.queryByRole("link", { name: "Members" })).not.toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(
      "Members [Not followed: invalid document identifier.]",
    );
  });

  it("puts a table in a region the keyboard can scroll, keeping its alignment", () => {
    show({
      blocks: [
        {
          type: "element",
          tag: "table",
          children: [
            {
              type: "element",
              tag: "tr",
              children: [
                {
                  type: "element",
                  tag: "td",
                  attrs: { align: "center" },
                  children: [text("4")],
                },
              ],
            },
          ],
        },
      ],
    });

    const region = screen.getByRole("region", { name: "Table, scrolls horizontally" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByRole("cell", { name: "4" })).toHaveClass(
      classes.alignCenter ?? "missing-css-module-class",
    );
  });

  /** A table of one label and value, with `headers` as its header cells' contents. */
  function labelledTable(headers: DocumentNode[][]): DocumentNode {
    const row = (tag: string, cells: DocumentNode[][]): DocumentNode => ({
      type: "element",
      tag: "tr",
      children: cells.map((children) => ({ type: "element", tag, children })),
    });

    return {
      type: "element",
      tag: "table",
      children: [
        { type: "element", tag: "thead", children: [row("th", headers)] },
        {
          type: "element",
          tag: "tbody",
          children: [row("td", [[text("Created")], [text("2026-02-10")]])],
        },
      ],
    };
  }

  it.each<[string, DocumentNode[][]]>([
    ["no content", [[], []]],
    ["only spaces", [[text("  ")], [text("\u00a0\n")]]],
  ])("leaves out a header whose every cell has %s, keeping the rows", (_content, headers) => {
    const { container } = show({ blocks: [labelledTable(headers)], unsupported: 0 });

    expect(container.querySelector("thead")).toBeNull();
    expect(screen.getAllByRole("row")).toHaveLength(1);
    expect(screen.getByRole("cell", { name: "Created" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "2026-02-10" })).toBeInTheDocument();
  });

  it("keeps every cell of a header when any one has words", () => {
    show({ blocks: [labelledTable([[], [text("Value")]])], unsupported: 0 });

    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
    expect(screen.getByRole("columnheader", { name: "Value" })).toBeInTheDocument();
  });

  it.each<[string, DocumentNode]>([
    ["an image left out", { type: "unsupported", description: "An image (Logo)." }],
    ["a tag it does not know", { type: "element", tag: "script", children: [] }],
  ])("keeps a header holding only the marker for %s", (_content, node) => {
    const { container } = show({ blocks: [labelledTable([[node], []])] });

    expect(container.querySelector("thead")).toHaveTextContent("Not shown");
  });

  it("keeps blank cells in the body of a table", () => {
    show({
      blocks: [
        {
          type: "element",
          tag: "table",
          children: [
            {
              type: "element",
              tag: "tbody",
              children: [
                {
                  type: "element",
                  tag: "tr",
                  children: [
                    { type: "element", tag: "td", children: [] },
                    { type: "element", tag: "td", children: [] },
                  ],
                },
              ],
            },
          ],
        },
      ],
      unsupported: 0,
    });

    expect(screen.getAllByRole("cell")).toHaveLength(2);
  });

  it("marks what it leaves out, and says how many items are not shown", () => {
    show(SAMPLE_DOCUMENT_WITH_GAPS);

    expect(screen.getByRole("note")).toHaveTextContent(
      "[Not shown: an image (Pathway diagram).]",
    );
    expect(screen.getByText("Some content is not shown")).toBeInTheDocument();
    expect(screen.getByText(/contains 1 item Turva does not display/)).toBeInTheDocument();
  });

  it("gives nothing inside the document a style attribute, outside Turva's own tables", () => {
    const { container } = show({
      ...SAMPLE_DOCUMENT_WITH_GAPS,
      blocks: SAMPLE_DOCUMENT_WITH_GAPS.blocks.filter(
        (node) => !(node.type === "element" && node.tag === "table"),
      ),
    });

    const rendered = container.querySelector(
      `.${classes.document ?? "missing-css-module-class"}`,
    );
    expect(rendered).not.toBeNull();
    expect(rendered?.querySelector("[style]")).toBeNull();
  });

  it("never takes a style from a table's content, or gives any of it one", () => {
    const styled = { style: "position: fixed; color: red" };
    const strong: DocumentNode = {
      type: "element",
      tag: "strong",
      attrs: styled as object,
      children: [text("Not approved")],
    };
    const cell = (children: DocumentNode[]): DocumentNode => ({
      type: "element",
      tag: "td",
      attrs: styled as object,
      children,
    });
    const { container } = show({
      blocks: [
        {
          type: "element",
          tag: "table",
          attrs: styled as object,
          children: [
            {
              type: "element",
              tag: "tbody",
              children: [
                {
                  type: "element",
                  tag: "tr",
                  children: [
                    cell([strong]),
                    cell([
                      { type: "document", document: "overview", children: [text("Overview")] },
                      { type: "unsupported", description: "An image (Logo)." },
                    ]),
                  ],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(container.innerHTML).not.toMatch(/position: ?fixed|color: ?red/);
    const cells = screen.getAllByRole("cell");
    expect(cells).toHaveLength(2);
    for (const { firstElementChild: content } of cells) {
      expect(content).not.toHaveAttribute("style");
      expect(content?.querySelector("[style]")).toBeNull();
    }
    expect(screen.getByText("Not approved").tagName).toBe("STRONG");
  });

  it("names a table after the heading above it", () => {
    show();

    expect(
      screen.getByRole("table", { name: "2. Clinical Safety Officer" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Table, scrolls horizontally" }),
    ).not.toBeInTheDocument();
  });

  it("follows the same link and placeholder rules in a table's cells", () => {
    const row = (...cells: DocumentNode[][]): DocumentNode => ({
      type: "element",
      tag: "tr",
      children: cells.map((children) => ({ type: "element", tag: "td", children })),
    });
    show({
      blocks: [
        {
          type: "element",
          tag: "table",
          children: [
            {
              type: "element",
              tag: "tbody",
              children: [
                row(
                  [
                    {
                      type: "external",
                      href: "javascript:alert(1)",
                      children: [text("disguised")],
                    },
                  ],
                  [{ type: "document", document: "..", children: [text("Elsewhere")] }],
                ),
              ],
            },
          ],
        },
      ],
    });

    expect(screen.getByRole("table", { name: "Table" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("disguised")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("invalid document identifier");
  });

  it("names an admonition by its title", () => {
    show();

    expect(screen.getByRole("complementary", { name: "Residual risk" })).toHaveTextContent(
      "Two hazards remain",
    );
  });

  it("shows the committed source as text when the formatted view is refused", () => {
    const source = "# Report\n\n<script>alert(1)</script>";
    const { container } = show({
      available: false,
      reason: "unsupported-formatting",
      message: "This document uses formatting Turva cannot show safely.",
      source,
      blocks: [],
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Formatted view unavailable");
    const region = screen.getByRole("region", { name: "Committed Markdown source" });
    expect(region.textContent).toBe(source);
    expect(container.querySelector("script")).toBeNull();
  });

  it("does not show source for any other refusal", () => {
    show({
      available: false,
      reason: "too-large",
      message: "This document is too large to show.",
      source: "# Not for display",
      blocks: [],
    });

    expect(screen.getByRole("alert")).toHaveTextContent("This document cannot be shown");
    expect(screen.queryByText("# Not for display")).not.toBeInTheDocument();
  });

  it("says when the committed version has no content", () => {
    show({ blocks: [], unsupported: 0 });

    expect(
      screen.getByText("This document has no content in the committed version."),
    ).toBeInTheDocument();
  });

  it("names a narrative in its own messages, for a hazard's or mitigation's page", () => {
    const { unmount } = renderWithRouter(
      <DocumentNodes document={SAMPLE_DOCUMENT_WITH_GAPS} slug="demo" what="narrative" />,
    );
    expect(screen.getByText(/This narrative contains 1 item/)).toBeInTheDocument();
    unmount();

    renderWithRouter(
      <DocumentNodes
        document={{ available: false, reason: "too-complex", blocks: [], unsupported: 0 }}
        slug="demo"
        what="narrative"
      />,
    );
    expect(screen.getByText("This narrative cannot be shown")).toBeInTheDocument();
    expect(screen.getByText("Turva could not show this narrative.")).toBeInTheDocument();
    expect(screen.queryByText(/document/)).toBeNull();
  });
});

// The fills, `--<name>-color`, are below the 3:1 a line needs on the dark
// card, so every line here takes a status word colour, `--<name>-text-color`.
describe("DocumentNodes.module.css line colours", () => {
  const css = fs.readFileSync(
    path.join(import.meta.dirname, "DocumentNodes.module.css"),
    "utf-8",
  );

  it("draws admonition stripes and the dashed border round a gap in the status word colours", () => {
    expect(css).toMatch(
      /\.admonition\s*{[^}]*border-left:\s*0\.25rem solid var\(--info-text-color\);/,
    );
    expect(css).toMatch(/\.danger\s*{[^}]*border-left-color:\s*var\(--alert-text-color\);/);
    expect(css).toMatch(/\.warning\s*{[^}]*border-left-color:\s*var\(--warning-text-color\);/);
    expect(css).toMatch(/\.success\s*{[^}]*border-left-color:\s*var\(--success-text-color\);/);
    expect(css).toMatch(
      /\.unsupported\s*{[^}]*border:\s*1px dashed var\(--warning-text-color\);/,
    );
    expect(css).not.toMatch(/var\(--(success|warning|outstanding|info|accent|alert)-color\)/);
  });
});
