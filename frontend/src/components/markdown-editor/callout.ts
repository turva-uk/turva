/**
 * Callouts: the boxes a safety file's site draws for an admonition, such
 * as `!!! note "Check the dose"`, and for a details block, `??? warning`,
 * which the site folds away until it is opened, or `???+`, open at first.
 *
 *     !!! note "Check the dose"
 *         Before every clinic.
 *
 * The site reads each as a box with a type, a title and a body of ordinary
 * blocks, each body line indented four spaces. The editor's dialect reads
 * those four spaces as code instead, so the readers here claim a callout
 * before it does: `readCallout` for both the comparison parser and the
 * editor, so the two can never read one differently.
 *
 * Only the form Python-Markdown itself reads is claimed. Anything else,
 * such as a body indented with a tab, is left to the parser as before,
 * reads differently from the server's reading, and is locked.
 */

import { Node, type JSONContent, type MarkdownToken } from "@tiptap/core";
import type { MarkedExtension, Tokens } from "marked";

import classes from "./MarkdownEditor.module.css";

/** Four spaces: the indentation of a callout's body. */
const INDENT = "    ";

/**
 * The first line of a callout, as Python-Markdown's admonition and
 * pymdownx's details read it: the marker, a one-word type, then any title
 * in double quotes, and nothing more on the line.
 */
const HEADER = /^(!!!|\?\?\?(\+)?) ?([A-Za-z0-9_-]+)(?: +"(.*?)")? *\n/;

/**
 * A title the editor can show as it is: words and everyday punctuation,
 * with no character any reader could take as formatting, no space at
 * either end and no two spaces together. A title with anything else is
 * not claimed, so the callout reads differently from the server's
 * reading and stays locked, rather than showing its formatting marks.
 */
const PLAIN_TITLE = /^[\p{L}\p{N}.,;:'\u2019?()/%-]+(?: [\p{L}\p{N}.,;:'\u2019?()/%-]+)*$/u;

/** Where a callout could start: a line opening with a marker. */
const STARTS = /^(?:!!!|\?\?\?)/m;

/** One callout, as written. */
export interface WrittenCallout {
  /** Every character it takes up, from its marker to the end of its body */
  raw: string;
  /** Its type, such as "note" or "warning", as written */
  kind: string;
  /** True for a details block, which the site folds away */
  collapsible: boolean;
  /** True for a details block written `???+`, which the site shows open */
  open: boolean;
  /** The title as written, or null when it has none and the site uses its type */
  title: string | null;
  /** Its body, with the four spaces of indentation taken off each line */
  body: string;
}

/**
 * Read the callout at the very start of `source`, or null when there is
 * none the editor can hold. The body is every following line indented
 * four spaces, with any blank lines between them; blank lines after the
 * last belong to what follows. A callout with no body, or with a title
 * that holds formatting, is not claimed.
 */
export function readCallout(source: string): WrittenCallout | null {
  const header = HEADER.exec(source);

  if (!header) return null;

  const [opening, marker = "", plus, kind = "", title] = header;

  if (title !== undefined && !PLAIN_TITLE.test(title)) return null;

  const lines = source.slice(opening.length).split("\n");
  const body: string[] = [];
  let taken = 0;

  for (const line of lines) {
    if (line.startsWith(INDENT)) {
      body.push(line.slice(INDENT.length));
      taken = body.length;
    } else if (line.trim() === "") {
      body.push("");
    } else {
      break;
    }
  }

  if (taken === 0) return null;

  const ending = taken < lines.length ? "\n" : "";

  return {
    raw: `${opening}${lines.slice(0, taken).join("\n")}${ending}`,
    kind,
    collapsible: marker !== "!!!",
    open: plus === "+",
    title: title ?? null,
    body: body.slice(0, taken).join("\n"),
  };
}

/** Where the first callout in `source` could start, or -1. */
export function calloutStart(source: string): number {
  return source.search(STARTS);
}

/**
 * The title the site shows: the one written, or the type with its first
 * letter in capitals and the rest not, as Python's `capitalize` makes it.
 */
export function shownTitle(kind: string, title: string | null): string {
  if (title !== null) return title;

  return `${kind.charAt(0).toUpperCase()}${kind.slice(1).toLowerCase()}`;
}

/** Write a callout's first line, as `readCallout` reads it. */
export function calloutHeader(attrs: Record<string, unknown> | undefined): string {
  const kind = String(attrs?.["kind"] ?? "note");
  const collapsible = attrs?.["collapsible"] === true;
  const marker = collapsible ? (attrs?.["open"] === true ? "???+" : "???") : "!!!";
  const title = attrs?.["title"];

  return typeof title === "string" ? `${marker} ${kind} "${title}"` : `${marker} ${kind}`;
}

interface CalloutToken extends Tokens.Generic {
  kind: string;
  collapsible: boolean;
  open: boolean;
  title: string | null;
}

/**
 * Callouts for the comparison reader, written as the HTML Python-Markdown
 * writes for them, so the browser's reading of a callout is built from
 * the same elements as the server's. The title needs no escaping: a
 * plain title holds no character HTML treats specially.
 */
export const calloutMarkedExtension: MarkedExtension = {
  extensions: [
    {
      name: "callout",
      level: "block",
      start: calloutStart,
      tokenizer(source) {
        const callout = readCallout(source);

        if (!callout) return undefined;

        const token: CalloutToken = {
          type: "callout",
          raw: callout.raw,
          kind: callout.kind,
          collapsible: callout.collapsible,
          open: callout.open,
          title: callout.title,
          tokens: this.lexer.blockTokens(callout.body, []),
        };

        return token;
      },
      renderer(token) {
        const callout = token as CalloutToken;
        const kind = callout.kind.toLowerCase();
        const title = shownTitle(kind, callout.title);
        const body = this.parser.parse(callout.tokens ?? []);

        if (!callout.collapsible) {
          return `<div class="admonition ${kind}">\n<p class="admonition-title">${title}</p>\n${body}</div>\n`;
        }

        const open = callout.open ? ' open="open"' : "";

        return `<details class="${kind}"${open}>\n<summary>${title}</summary>\n${body}</details>\n`;
      },
    },
  ],
};

/** What the site does with a details block, which the editor always shows open. */
function calloutLabel(collapsible: boolean, open: boolean): string {
  if (!collapsible) return "";

  return open ? " (open on the published page)" : " (folded on the published page)";
}

/**
 * A callout in the editor: a box with its type and title above a body
 * the person edits like any other text. The type and title are shown,
 * not edited, and written back as they were read.
 */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      kind: { default: "note", rendered: false },
      title: { default: null, rendered: false },
      collapsible: { default: false, rendered: false },
      open: { default: false, rendered: false },
    };
  },

  parseHTML() {
    // Never made from pasted HTML: only from a document's Markdown.
    return [];
  },

  renderHTML({ node }) {
    const kind = String(node.attrs["kind"] ?? "note");
    const title = shownTitle(kind, (node.attrs["title"] as string | null) ?? null);
    const label = calloutLabel(node.attrs["collapsible"] === true, node.attrs["open"] === true);

    return [
      "div",
      { "data-callout": kind.toLowerCase(), class: classes.callout },
      ["div", { class: classes.calloutTitle, contenteditable: "false" }, `${title}${label}`],
      ["div", { class: classes.calloutBody }, 0],
    ];
  },

  markdownTokenizer: {
    name: "callout",
    level: "block",
    start: calloutStart,
    tokenize: (source, _tokens, lexer) => {
      const callout = readCallout(source);

      if (!callout) return undefined;

      return {
        type: "callout",
        raw: callout.raw,
        kind: callout.kind,
        collapsible: callout.collapsible,
        open: callout.open,
        title: callout.title,
        tokens: lexer.blockTokens(callout.body),
      };
    },
  },

  parseMarkdown: (token: MarkdownToken, helpers) => {
    const node: JSONContent = {
      type: "callout",
      attrs: {
        kind: token["kind"],
        title: token["title"] ?? null,
        collapsible: token["collapsible"] === true,
        open: token["open"] === true,
      },
      content: helpers.parseChildren(token.tokens ?? []),
    };

    return node;
  },

  renderMarkdown: (node: JSONContent, helpers) => {
    const body = (node.content ?? [])
      .map((block) => {
        const text = helpers.renderChildren([block]).replace(/^\n+|\n+$/g, "");

        // As in a list item: up to three spaces carried in a paragraph's
        // text from an indented source are not written back, or they
        // would grow on every save.
        return block.type === "paragraph" ? text.replace(/^ {1,3}(?=[^ \t\n])/gm, "") : text;
      })
      .join("\n\n")
      .split("\n")
      .map((line) => (line ? `${INDENT}${line}` : line))
      .join("\n");

    return `${calloutHeader(node.attrs)}\n${body}`;
  },
});
