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
  Extension,
  type Extensions,
  type JSONContent,
  type MarkdownParseResult,
  type MarkdownRendererHelpers,
  type MarkdownToken,
  type RenderContext,
  Node as EditorNode,
  wrappingInputRule,
} from "@tiptap/core";
import CodeBlock from "@tiptap/extension-code-block";
import { BulletList, OrderedList } from "@tiptap/extension-list";
import Paragraph from "@tiptap/extension-paragraph";
import { Table, TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { Callout } from "./callout";
import { HtmlComment } from "./htmlComment";
import { SourceLineEndings } from "./sourceLineEndings";

/**
 * The one written form. The editor reads Markdown the way GitHub does,
 * while a safety file's readers use Python-Markdown, and the two agree
 * only on part of what either accepts. So the editor writes the form both
 * read the same way: nested content indented four spaces, never a tab, a
 * blank line between blocks, and a line break as two trailing spaces.
 * Python-Markdown needs four spaces to nest, and reads no other line break.
 */
const INDENT = "    ";
/**
 * How a line of words may not start, as written, because a reader would
 * take it for a heading, a quote, a bullet or a rule rather than words: a
 * hash or an angle bracket, or a dash or plus before a space, another dash
 * or nothing. The editor's own escapes cover the rest, such as `*`.
 */
const OPENS_A_BLOCK = /^([#>]|[-+](?=[\s-]|$))/;
/**
 * A number and a bracket typed at the start of a line, then a space: the
 * way many people number steps, so it starts a numbered list as `1. ` does.
 * The list is written `1.`, since the file's readers take `1)` for words.
 */
const NUMBERED_WITH_A_BRACKET = /^(\d+)\)\s$/;
/** A number, then a full stop or bracket before a space or nothing: a numbered item. */
const OPENS_A_NUMBERED_ITEM = /^(\d+)([.)])(?=\s|$)/;
/**
 * Three exclamation marks or question marks at the start of a line, which
 * the PDF reads as the start of a box when words that look like a type
 * follow: `??? Help me` is a folded box titled "Help", and "me" is lost.
 */
const OPENS_A_BOX = /^(?:!(?=!!)|\?(?=\?\?))/;
/**
 * A line of nothing but equals signs, which every reader takes as the
 * underline of a heading when it follows a line of words, so the words
 * above become a heading and the line is lost. Or three equals signs at the
 * start of a line, which a safety file's website with the older settings
 * reads as a tab.
 */
const UNDERLINES_A_HEADING = /^=(?:(?==*\s*$)|(?===))/;
/**
 * How the first mark of either is stored: as a character reference, which
 * every reader shows as the mark alone. A backslash will not do.
 * Python-Markdown has no escape for a question mark or an equals sign, so
 * it would show the backslash, and the editor's own reader takes `\!!!`
 * for the start of a box after a line break.
 */
const AS_TYPED: Record<string, string> = { "!": "&#33;", "?": "&#63;", "=": "&#61;" };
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
 * A paragraph's Markdown with each line's opening escaped where a reader
 * would otherwise take it for something other than words, so `1) Check
 * the dose` is stored as `1\) Check the dose` and shown as typed, and
 * `??? Help me` as `&#63;?? Help me`. Every reader of the file, the
 * editor's and Python-Markdown, reads each of these as the character
 * alone. A line after a line break is protected too, since a list can
 * start there.

 */
export function protectLineStarts(written: string): string {
  return written
    .split("\n")
    .map((line) =>
      line
        .replace(OPENS_A_BLOCK, "\\$1")
        .replace(OPENS_A_NUMBERED_ITEM, "$1\\$2")
        .replace(OPENS_A_BOX, (mark) => AS_TYPED[mark] ?? mark)
        .replace(UNDERLINES_A_HEADING, (mark) => AS_TYPED[mark] ?? mark),
    )
    .join("\n");
}

/** Escape each curly bracket that opens, `{`, as `\{`. */
export function escapeBraces(text: string): string {
  return text.replace(/\{/g, "\\{");
}

/**
 * Write each tilde the library escaped, `\~`, as the character reference
 * `&#126;` instead. Python-Markdown, which Turva and the PDF read with, has
 * no escape for a tilde, so `\~` would show its backslash there; every
 * reader shows `&#126;` as the tilde alone. A tilde typed as words always
 * reaches here escaped, and a typed `&` is already `&amp;`, so nothing a
 * person typed can turn into a reference.
 */
export function tildesAsReferences(text: string): string {
  return text.replace(/\\~/g, "&#126;");
}

/** The Markdown writer's escape for the words of a text, which code never reaches. */
interface TextEscape {
  escapeMarkdownSyntax: (text: string) => string;
}

function hasTextEscape(manager: unknown): manager is TextEscape {
  return (
    typeof manager === "object" &&
    manager !== null &&
    "escapeMarkdownSyntax" in manager &&
    typeof manager.escapeMarkdownSyntax === "function"
  );
}

/**
 * Curly brackets typed as words are stored escaped, so `Approved by the
 * board {: .hidden }` or `{{ name }}` is shown as typed, and a tilde as
 * `&#126;`, so `~small~` is too. A safety file's
 * website, with its older settings, reads `{: .hidden }` after a heading,
 * bold words or a link, or on a line of its own, as styling that can hide
 * text. Every reader shows `\{` as the bracket alone.
 *
 * The library keeps its escape for words private, so it is reached
 * through `hasTextEscape`, and the editor fails to open rather than write
 * a bracket unescaped if a later version drops it. The library calls that
 * escape for words only, never for code, so code is stored as typed. This
 * comes after `Markdown`, whose set-up makes the writer.
 */
const EscapedForEveryReader = Extension.create({
  name: "escapedForEveryReader",

  onBeforeCreate() {
    const manager: unknown = this.editor.markdown;
    if (!hasTextEscape(manager)) {
      throw new Error("The Markdown writer's escape for words is unavailable");
    }

    const escapeWords = manager.escapeMarkdownSyntax.bind(manager);
    manager.escapeMarkdownSyntax = (text: string) =>
      escapeBraces(tildesAsReferences(escapeWords(text)));
  },
});

/**
 * Prose, tables and the notes left as HTML comments. A table's columns
 * are not resizable: a width set by dragging could not be written to
 * Markdown, so it would be lost on the next save.
 */
/** The shortcut that turns a line into a code sample. */
const CREATES_A_CODE_SAMPLE = "Mod-Alt-c";

export function markdownEditorExtensions(): Extensions {
  return [
    StarterKit.configure({
      link: false,
      bulletList: false,
      orderedList: false,
      paragraph: false,
      codeBlock: false,
    }),
    // A code sample a document already holds opens and saves as it is,
    // but nobody makes a new one: three backticks and a space, or
    // Ctrl+Alt+C, turned a paragraph into one by accident, and a safety
    // document has no need of one.
    CodeBlock.extend({
      addInputRules() {
        return [];
      },
      addKeyboardShortcuts() {
        const shortcuts = this.parent?.() ?? {};

        return Object.fromEntries(
          Object.entries(shortcuts).filter(([keys]) => keys !== CREATES_A_CODE_SAMPLE),
        );
      },
    }),
    // Words typed at the start of a line, such as `1) Check the dose` or
    // `#1 priority`, are stored as typed rather than read back as a list
    // or a heading.
    Paragraph.extend({
      renderMarkdown(node, helpers, context) {
        // A missing writer must never write a paragraph as nothing.
        if (!this.parent) throw new Error("The paragraph Markdown serializer is unavailable");

        return protectLineStarts(this.parent(node, helpers, context));
      },
    }),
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
      addInputRules() {
        const withABracket = wrappingInputRule({
          find: NUMBERED_WITH_A_BRACKET,
          type: this.type,
          getAttributes: (match) => ({ start: Number(match[1]) }),
          // Joins the list just above when the number carries it on, as `1. ` does.
          joinPredicate: (match, node) =>
            node.childCount + Number(node.attrs["start"]) === Number(match[1]),
        });

        return [...(this.parent?.() ?? []), withABracket];
      },
    }),
    // A link is always written in full, as `[words](address)`, even when
    // its words are its own address. Written bare, the address is a link to
    // the editor and plain text to Turva's reader, so the save was refused.
    Link.configure({ openOnClick: false }),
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
    Callout,
    SourceLineEndings,
    Markdown.configure({ indentation: { style: "space", size: INDENT.length } }),
    EscapedForEveryReader,
  ];
}
