/**
 * What `MarkdownEditor` can hold, and so what it can write back.
 *
 * Kept apart from the component so a test can build the same editor
 * without React and check that a document comes back as it went in.
 * Anything the editor cannot hold it drops on reading, and saving then
 * writes the document without it: that is how a safety file's tables
 * were lost before `TableKit` was added here.
 */

import { Link } from "@mantine/tiptap";
import {
  Editor,
  type Extensions,
  type JSONContent,
  type MarkdownParseResult,
  type MarkdownRendererHelpers,
  type MarkdownToken,
  type RenderContext,
  Node as EditorNode,
} from "@tiptap/core";
import { BulletList, OrderedList } from "@tiptap/extension-list";
import { Table, TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { commentBody, HtmlComment } from "./htmlComment";
import { fidelityParser } from "./structure";

/**
 * The one written form. The editor reads Markdown the way GitHub does,
 * while a safety file's readers use Python-Markdown, and the two agree
 * only on part of what either accepts. So the editor writes the form both
 * read the same way: nested content indented four spaces, never a tab, a
 * blank line between blocks, and a line break as two trailing spaces.
 * Python-Markdown needs four spaces to nest, and reads no other line break.
 */
const INDENT = "    ";
const BULLETS = ["-", "*", "+"];
/**
 * What an empty item of a nested list holds when written, as the library
 * itself writes it. A bare marker under its parent's line of text reads as
 * "that line is a heading". No form of an empty item is read the same by
 * every reader, so the checks on a save must catch one: the writer cannot.
 */
const EMPTY_NESTED_ITEM = "&nbsp;";

/** What a list keeps from its source, so a one-word fix changes one word. */
function listAttributes() {
  return {
    // Whether the source had blank lines between items. Readers draw such
    // a list with each item as a paragraph, so it is written back that way.
    loose: { default: false, rendered: false },
    // The bullet the source used. Neither is drawn: both are about the
    // written form only.
    marker: { default: "-", rendered: false },
  };
}

/** Add what `listAttributes` keeps to a list read from Markdown. */
function withListAttributes(
  parsed: MarkdownParseResult,
  token: MarkdownToken,
): MarkdownParseResult {
  if (Array.isArray(parsed)) return parsed;

  const bullet = /^\s*([-*+])/.exec(token.raw ?? "")?.[1];

  return {
    ...parsed,
    attrs: { ...parsed.attrs, loose: token["loose"] === true, marker: bullet ?? "-" },
  };
}

/**
 * The numbered list, without the library's hand-written reader for it.
 *
 * That reader takes letters and Roman numerals as list numbers, so
 * "a. First" opens as a numbered list that no reader of the file shows,
 * and it reads formatting in a nested item as plain text. Without it, a
 * numbered list is read by the same parser as every other block, as a
 * bullet list already is.
 */
const numberedListConfig = { ...OrderedList.config };
delete numberedListConfig.markdownTokenizer;
const NumberedList = EditorNode.create(numberedListConfig);

/**
 * Whether a list is written, and so read, with its items spaced apart.
 * Readers decide that for a whole run of items: a list is loose when its
 * source was, or when an item holds more than one block of text, which
 * cannot be written any other way.
 */
export function isLooseList(list: JSONContent): boolean {
  return (
    list.attrs?.["loose"] === true ||
    (list.content ?? []).some(
      (item) => (item.content ?? []).filter((block) => !isList(block)).length > 1,
    )
  );
}

function isList(node: JSONContent): boolean {
  return node.type === "bulletList" || node.type === "orderedList";
}

/** Indent every line that has text. A blank line stays empty, with no trailing spaces. */
function indented(text: string): string {
  return text
    .split("\n")
    .map((line) => (line ? `${INDENT}${line}` : line))
    .join("\n");
}

/**
 * One block of a list item, with no blank lines round it. A paragraph
 * read from an indented source can carry up to three spaces of that
 * indentation in its text, where nobody can see it and no reader counts
 * it. It is not written back, or it would grow on every save. Four or
 * more are left alone: that much indentation is what makes a line such
 * as "- not an item" text, and not the start of a list.
 */
function blockText(block: JSONContent, helpers: MarkdownRendererHelpers): string {
  const text = helpers.renderChildren([block]).replace(/^\n+|\n+$/g, "");

  return block.type === "paragraph" ? text.replace(/^ {1,3}(?=[^ \t\n])/gm, "") : text;
}

/** The number a list starts from: the one it was given, or 1 when that is no number. */
export function startOf(list: JSONContent): number {
  const start = Number(list.attrs?.["start"] ?? 1);

  return Number.isInteger(start) && start >= 0 ? start : 1;
}

/**
 * Write a list in the one form. Every item is written the same way, tight
 * or loose, because readers decide that for a whole run of items: a list
 * is loose when its source was, or when an item holds more than one block
 * of text, which cannot be written any other way.
 */
function writeList(
  node: JSONContent,
  helpers: MarkdownRendererHelpers,
  context?: RenderContext,
): string {
  const items = node.content ?? [];
  const ordered = node.type === "orderedList";
  const start = startOf(node);
  const emptyItem = (context?.level ?? 0) > 0 ? EMPTY_NESTED_ITEM : "";
  const marker = String(node.attrs?.["marker"] ?? "-");
  const bullet = BULLETS.includes(marker) ? marker : "-";
  const loose = isLooseList(node);

  return items
    .map((item, index) => {
      const prefix = ordered ? `${String(start + index)}. ` : `${bullet} `;
      const [first, ...rest] = (item.content ?? []).map((block) => ({
        block,
        text: blockText(block, helpers),
      }));
      const [opening = "", ...carriedOn] = (first?.text ?? "").split("\n");
      // The first line is never trimmed: two spaces at its end are a line break.
      let written = [`${prefix}${opening || emptyItem}`, ...carriedOn.map(indented)].join("\n");

      for (const { block, text } of rest) {
        written += `${loose || !isList(block) ? "\n\n" : "\n"}${indented(text)}`;
      }

      return written;
    })
    .join(loose ? "\n\n" : "\n");
}

/**
 * Prose, tables and the notes left as HTML comments. A table's columns
 * are not resizable: a width set by dragging could not be written to
 * Markdown, so it would be lost on the next save.
 */
export function markdownEditorExtensions(): Extensions {
  return [
    StarterKit.configure({ link: false, bulletList: false, orderedList: false }),
    BulletList.extend({
      addAttributes() {
        return { ...this.parent?.(), ...listAttributes() };
      },
      parseMarkdown(token, helpers) {
        // A missing reader must never read a list as nothing.
        if (!this.parent) throw new Error("The bullet list Markdown reader is unavailable");

        return withListAttributes(this.parent(token, helpers), token);
      },
      renderMarkdown: writeList,
    }),
    NumberedList.extend({
      addAttributes() {
        return { ...this.parent?.(), ...listAttributes() };
      },
      parseMarkdown(token, helpers) {
        if (token.type !== "list" || token["ordered"] !== true) return [];

        const start = typeof token["start"] === "number" ? token["start"] : 1;
        const list = {
          type: "orderedList",
          attrs: { start },
          content: helpers.parseChildren(token.items ?? []),
        };

        return withListAttributes(list, token);
      },
      renderMarkdown: writeList,
    }),
    Link.extend({
      renderMarkdown(node, helpers, context) {
        if (!this.parent) throw new Error("The link Markdown serializer is unavailable");
        const explicit = this.parent(node, helpers, context);
        const text = helpers.renderChildren(node);
        // Tiptap renders mark delimiters around a placeholder, exposing the
        // real span separately in the render context. Compare that span,
        // while returning the placeholder so delimiter extraction still works.
        const span = context.meta?.["markText"];
        const content = typeof span === "string" ? span : text;
        const reference = this.parent(
          node,
          { ...helpers, renderChildren: () => content },
          context,
        );
        // Shorten only real link nodes with the same parsed meaning. A
        // whole-document regex also rewrites link-like text inside code.
        return fidelityParser.parseInline(content) === fidelityParser.parseInline(reference)
          ? text
          : explicit;
      },
    }).configure({ openOnClick: false }),
    TableKit.configure({ table: false }),
    Table.extend({
      // The table writes a blank line above and below itself, and the
      // document adds its own between blocks, which made two. One form
      // has exactly one, so the table's own are taken off.
      renderMarkdown(node, helpers, context) {
        // A missing writer must never write a table as nothing.
        if (!this.parent) throw new Error("The table Markdown serializer is unavailable");

        return this.parent(node, helpers, context).replace(/^\n+|\n+$/g, "");
      },
    }).configure({ resizable: false }),
    HtmlComment,
    Markdown.configure({ indentation: { style: "space", size: INDENT.length } }),
  ];
}

/**
 * Whether the editor preserves the parsed Markdown, including punctuation.
 *
 * The text is read into an editor nobody sees and written back, and the
 * parsed output compared. Harmless source formatting may differ; changes to
 * content or structure fail closed. Unsupported resources and raw HTML are
 * rejected before Tiptap can parse HTML into browser elements. Standalone
 * comments are safe because HtmlComment renders their body as text.
 */
export function editorKeepsEverything(markdown: string): boolean {
  let editor: Editor | null = null;
  try {
    let unsupported = false;
    void fidelityParser.walkTokens(fidelityParser.lexer(markdown), (token) => {
      if (
        token.type === "image" ||
        (token.type === "html" && (token.block === false || commentBody(token.raw) === null))
      ) {
        unsupported = true;
      }
    });
    if (unsupported) return false;
    editor = new Editor({
      extensions: markdownEditorExtensions(),
      content: markdown,
      contentType: "markdown",
    });
    return fidelityParser.parse(editor.getMarkdown()) === fidelityParser.parse(markdown);
  } catch {
    // Refusing rich editing must leave the original source available.
    return false;
  } finally {
    editor?.destroy();
  }
}
