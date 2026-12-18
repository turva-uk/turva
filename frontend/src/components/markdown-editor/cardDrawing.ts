/**
 * A part drawn for a card exactly as the editor draws it, but as plain
 * elements: nothing in it can be typed into, focused or selected with the
 * document's text.
 *
 * The editor's own schema and extensions turn the part's node into
 * elements, so a table or a list reads the same in a card as in
 * the document around it. Links keep their words and lose their address,
 * so a card never takes the person away from their draft.
 *
 * No React import: it is tested on its own.
 */

import { getSchema, type JSONContent } from "@tiptap/core";
import { DOMSerializer, Fragment, Node, type Schema } from "@tiptap/pm/model";

import { markdownEditorExtensions } from "./extensions";

let schema: Schema | null = null;

/**
 * The editor's schema, built once, with underline and strikethrough: a
 * card only draws a part `cardContent` has already read as its file's
 * readers do, so a part holds either only where the file's site shows it.
 */
function editorSchema(): Schema {
  schema ??= getSchema(markdownEditorExtensions({ marks: true }));

  return schema;
}

/** The elements the editor draws for one part's node, from `cardContent`. */
export function drawnPart(content: JSONContent): DocumentFragment {
  const current = editorSchema();
  const node = Node.fromJSON(current, content);
  const drawn = document.createDocumentFragment();

  drawn.append(DOMSerializer.fromSchema(current).serializeFragment(Fragment.from(node)));

  for (const link of drawn.querySelectorAll("a")) link.removeAttribute("href");
  for (const each of drawn.querySelectorAll("[contenteditable]")) {
    each.removeAttribute("contenteditable");
  }

  return drawn;
}
