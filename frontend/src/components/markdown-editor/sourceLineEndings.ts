/**
 * A line ending inside a paragraph's source, shown as the space a reader sees.
 *
 * A paragraph's Markdown can run over several lines. Every reader of a
 * safety file shows each of those line endings as a space, but the editor
 * drew it as a line break the page does not have. The line ending stays in
 * the editor's text exactly as written, so the text is written back
 * character for character. This extension only changes how it is drawn: it
 * wraps the line ending, and the spaces either side of it, in a span whose
 * white space is collapsed, which a browser draws as one space.
 *
 * A line break the page does have is a `hardBreak` node, not text, and code
 * keeps its lines, so neither is touched.
 */

import { Extension } from "@tiptap/core";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import classes from "./MarkdownEditor.module.css";

/** A line ending, with the spaces or tabs either side of it. */
const LINE_ENDING = /[ \t]*\n[ \t]*/g;

/** Where each line ending sits in a document's text, outside code. */
export function sourceLineEndings(doc: DocumentNode): { from: number; to: number }[] {
  const found: { from: number; to: number }[] = [];

  doc.descendants((node, position, parent) => {
    if (!node.isText) return !node.type.spec.code;
    if (parent?.type.spec.code || node.marks.some((mark) => mark.type.spec.code)) return false;

    for (const match of (node.text ?? "").matchAll(LINE_ENDING)) {
      found.push({
        from: position + match.index,
        to: position + match.index + match[0].length,
      });
    }

    return false;
  });

  return found;
}

function decorations(doc: DocumentNode): DecorationSet {
  return DecorationSet.create(
    doc,
    sourceLineEndings(doc).map(({ from, to }) =>
      Decoration.inline(from, to, {
        nodeName: "span",
        class: classes.sourceLineEnding ?? "",
        "data-source-line-ending": "",
      }),
    ),
  );
}

export const SourceLineEndings = Extension.create({
  name: "sourceLineEndings",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("sourceLineEndings"),
        state: {
          init: (_, state) => decorations(state.doc),
          apply: (transaction, previous) =>
            transaction.docChanged ? decorations(transaction.doc) : previous,
        },
        props: {
          decorations(state) {
            return this.getState(state);
          },
        },
      }),
    ];
  },
});
