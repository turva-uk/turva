/**
 * The parts of a document the editor holds but may not write.
 *
 * A locked block is a `ProtectedBlock`: one node the person cannot type
 * into, which shows the block as a reader would and is kept by its id. The
 * editor's writer never sees its text, so it cannot escape or reflow it.
 *
 * A locked block the person unlocked is an `UnlockedBlock`: the editor's
 * own reading of its text, in formatted blocks the person edits, drawn
 * below the original copy. It is sent as new blocks once ticked as checked.
 *
 * Every top-level block also carries the id of the block it opened as, in
 * `blockId`, so a save can tell a block left alone from one changed.
 */

import { Extension, Node, type Editor, type JSONContent } from "@tiptap/core";
import type { Node as DocumentNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { ReactNodeViewRenderer } from "@tiptap/react";

import type { EditedPart } from "./blocks";
import {
  CarriedChangeView,
  CarriedEditView,
  TheirChangeView,
  TheirDeletionView,
} from "./ConflictPartViews";
import LockedPartView from "./LockedPartView";
import UnlockedPartView from "./UnlockedPartView";

/** The node types a formatted top-level block can be. */
const BLOCK_TYPES = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "blockquote",
  "codeBlock",
  "horizontalRule",
  "table",
  "htmlComment",
  "callout",
];

/**
 * Set on a transaction that adds, removes or swaps a locked part on
 * purpose: unlocking it, putting it back, or deleting it from its note.
 * Any other change that would do so is refused.
 */
const LOCKED_PART_CHANGE = "lockedPartChange";

/**
 * The id of the block each formatted block opened as. Not drawn, and not
 * carried over when a block is split: the half that is new has no id, so
 * it is sent as a new block.
 */
export const BlockIds = Extension.create({
  name: "blockIds",

  addGlobalAttributes() {
    return [
      {
        types: BLOCK_TYPES,
        attributes: {
          blockId: { default: null, keepOnSplit: false, rendered: false },
        },
      },
    ];
  },
});

function blockIdAttribute() {
  return { blockId: { default: null, rendered: false } };
}

/** A locked block: kept exactly as stored, and changed only by unlocking it. */
export const ProtectedBlock = Node.create({
  name: "protectedBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes: blockIdAttribute,

  parseHTML() {
    // Never made from pasted or dropped HTML: only from a document's blocks.
    return [];
  },

  renderHTML() {
    return ["div", { "data-protected-block": "" }];
  },

  addNodeView() {
    return ReactNodeViewRenderer(LockedPartView);
  },
});

/** A locked block the person unlocked, holding the editor's copy of it. */
export const UnlockedBlock = Node.create({
  name: "unlockedBlock",
  group: "block",
  content: "block+",
  // Its blocks cannot be joined with the ones round it, so an edit inside
  // never reaches outside, and one outside never reaches in.
  isolating: true,
  defining: true,
  draggable: false,
  selectable: false,

  addAttributes: blockIdAttribute,

  parseHTML() {
    return [];
  },

  renderHTML() {
    return ["div", { "data-unlocked-block": "" }, 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(UnlockedPartView);
  },
});

function changeIdAttribute() {
  return { changeId: { default: null, rendered: false } };
}

/**
 * One of the person's own changes, carried over from a save that met a
 * newer version: undecided, kept or dropped. Drawn whole by its view, and
 * saved from the entries already sent, so the editor never writes it.
 */
export const CarriedChangeNode = Node.create({
  name: "carriedChange",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes: changeIdAttribute,

  parseHTML() {
    return [];
  },

  renderHTML() {
    return ["div", { "data-carried-change-node": "" }];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CarriedChangeView);
  },
});

/** A carried-over change the person chose to edit: its parts, in the editor. */
export const CarriedEditNode = Node.create({
  name: "carriedEdit",
  group: "block",
  content: "block+",
  isolating: true,
  defining: true,
  draggable: false,
  selectable: false,

  addAttributes: changeIdAttribute,

  parseHTML() {
    return [];
  },

  renderHTML() {
    return ["div", { "data-carried-edit-node": "" }, 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CarriedEditView);
  },
});

/** Somebody else's change: the newer version's parts, labelled, and edited as usual. */
export const TheirChangeNode = Node.create({
  name: "theirChange",
  group: "block",
  content: "block+",
  draggable: false,
  selectable: false,

  addAttributes: changeIdAttribute,

  parseHTML() {
    return [];
  },

  renderHTML() {
    return ["div", { "data-their-change-node": "" }, 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(TheirChangeView);
  },
});

/** Where somebody else deleted parts: a label with nothing to edit. */
export const TheirDeletionNode = Node.create({
  name: "theirDeletion",
  group: "block",
  atom: true,
  selectable: false,
  draggable: false,

  addAttributes: changeIdAttribute,

  parseHTML() {
    return [];
  },

  renderHTML() {
    return ["div", { "data-their-deletion-node": "" }];
  },

  addNodeView() {
    return ReactNodeViewRenderer(TheirDeletionView);
  },
});

/** The node types that hold a carried-over change. */
const CARRIED_TYPES = new Set(["carriedChange", "carriedEdit"]);

/** Whether a node is a part only a deliberate change may add or remove. */
function isGuardedPart(node: DocumentNode): boolean {
  return (
    node.type.name === "protectedBlock" ||
    node.type.name === "unlockedBlock" ||
    CARRIED_TYPES.has(node.type.name)
  );
}

/**
 * Refuse any change that would remove, copy or add a locked or unlocked
 * part, except one made on purpose from its note or its tick box. A
 * selection deleted across a locked part leaves the document as it was,
 * so the part can never go missing without the person deleting it.
 */
export const LockedPartGuard = Extension.create({
  name: "lockedPartGuard",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("lockedPartGuard"),
        filterTransaction(transaction, state) {
          if (!transaction.docChanged || transaction.getMeta(LOCKED_PART_CHANGE) === true) {
            return true;
          }

          return lockedPartsIn(state.doc) === lockedPartsIn(transaction.doc);
        },
      }),
    ];
  },
});

/**
 * Whether the selection holds a whole locked or unlocked part, which
 * anything typed or pasted would replace. `LockedPartGuard` refuses that
 * change, so a paste over one says so rather than claiming to have
 * pasted. A cursor inside an unlocked part's text does not count.
 */
export function selectionCoversLockedPart(state: EditorState): boolean {
  const { from, to } = state.selection;
  let covered = false;

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (isGuardedPart(node) && pos >= from && pos + node.nodeSize <= to) covered = true;

    return !covered;
  });

  return covered;
}

/** Every locked and unlocked part in a document, as one comparable string. */
function lockedPartsIn(doc: DocumentNode): string {
  const parts: string[] = [];

  doc.descendants((node) => {
    if (CARRIED_TYPES.has(node.type.name)) {
      parts.push(`carried:${String(node.attrs["changeId"])}`);
    } else if (isGuardedPart(node)) {
      parts.push(`${node.type.name}:${String(node.attrs["blockId"])}`);
    }

    return true;
  });

  return parts.join(",");
}

/**
 * Put `replacement` where the locked or unlocked part `id` is, or remove
 * the part when there is none. Kept out of the undo history: undoing an
 * edit never brings back or takes away a whole part. Returns where the
 * part was, or null when the document does not hold it exactly once.
 */
export function replaceLockedPart(
  editor: Editor,
  id: number,
  replacement: JSONContent | null,
): number | null {
  const matches: { pos: number; size: number }[] = [];

  // Anywhere in the document: a locked part may sit inside somebody
  // else's change after a conflict.
  editor.state.doc.descendants((node, offset) => {
    const isPart = node.type.name === "protectedBlock" || node.type.name === "unlockedBlock";

    if (isPart && node.attrs["blockId"] === id)
      matches.push({ pos: offset, size: node.nodeSize });

    return !isPart;
  });

  return replaceAt(editor, matches, replacement);
}

/**
 * Put `replacement` where the carried-over change `changeId` is: its
 * decision made, or undone. Out of the undo history, as for a locked part.
 * Returns where the change was, or null when the document does not hold
 * it exactly once.
 */
export function replaceCarriedChange(
  editor: Editor,
  changeId: number,
  replacement: JSONContent,
): number | null {
  const matches: { pos: number; size: number }[] = [];

  editor.state.doc.forEach((node, offset) => {
    if (CARRIED_TYPES.has(node.type.name) && node.attrs["changeId"] === changeId) {
      matches.push({ pos: offset, size: node.nodeSize });
    }
  });

  return replaceAt(editor, matches, replacement);
}

function replaceAt(
  editor: Editor,
  matches: readonly { pos: number; size: number }[],
  replacement: JSONContent | null,
): number | null {
  const [at] = matches;

  if (at === undefined || matches.length > 1) return null;

  const transaction = editor.state.tr;

  if (replacement === null) transaction.delete(at.pos, at.pos + at.size);
  else
    transaction.replaceWith(at.pos, at.pos + at.size, editor.schema.nodeFromJSON(replacement));
  transaction.setMeta(LOCKED_PART_CHANGE, true).setMeta("addToHistory", false);
  editor.view.dispatch(transaction);

  return at.pos;
}

/**
 * The document's opening content: each editable block as the editor's
 * node for it, carrying its id, and each locked block as a protected one.
 */
export function openingDocument(
  blocks: readonly { block: { id: number }; content: JSONContent | null }[],
): JSONContent {
  const content = blocks.map(({ block, content: node }) =>
    node === null
      ? { type: "protectedBlock", attrs: { blockId: block.id } }
      : { ...node, attrs: { ...node.attrs, blockId: block.id } },
  );

  return { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] };
}

/**
 * What the editor holds, as the parts a save is built from. `checked` is
 * the set of unlocked and Markdown-edited parts whose box is ticked, and
 * `markdown` the Markdown written for each locked part edited that way.
 *
 * After a conflict, somebody else's change and a carried-over change the
 * person is editing give their parts as if they stood alone, and
 * `carried` gives the parts each other carried-over change saves as.
 */
export function editedParts(
  doc: JSONContent,
  checked: ReadonlySet<number>,
  markdown: ReadonlyMap<number, string> = new Map(),
  carried: (changeId: number) => EditedPart[] = () => {
    throw new Error("A carried-over change is in a document that met no conflict");
  },
): EditedPart[] {
  return (doc.content ?? []).flatMap((node): EditedPart[] => {
    const id = node.attrs?.["blockId"];

    if (node.type === "theirChange" || node.type === "carriedEdit") {
      return editedParts({ content: node.content ?? [] }, checked, markdown, carried);
    }
    if (node.type === "theirDeletion") return [];
    if (node.type === "carriedChange") return carried(Number(node.attrs?.["changeId"]));
    if (node.type === "protectedBlock") {
      const text = markdown.get(Number(id));

      return [
        text === undefined
          ? { id: Number(id) }
          : { id: Number(id), markdown: { text, checked: checked.has(Number(id)) } },
      ];
    }
    if (node.type === "unlockedBlock") {
      return [
        {
          id: Number(id),
          unlocked: {
            content: (node.content ?? []).map(withoutBlockIds),
            checked: checked.has(Number(id)),
          },
        },
      ];
    }

    const content = withoutBlockIds(node);

    return [typeof id === "number" ? { id, content } : { content }];
  });
}

/** A node as the editor's writer would hold it, with no block ids in it. */
function withoutBlockIds(node: JSONContent): JSONContent {
  const attrs = Object.fromEntries(
    Object.entries(node.attrs ?? {}).filter(([name]) => name !== "blockId"),
  );
  const bare: JSONContent = { ...node };

  // A node with no attributes of its own has none at all once its id is
  // gone, as the editor's writer would hold it.
  if (Object.keys(attrs).length > 0) bare.attrs = attrs;
  else delete bare.attrs;
  if (node.content) bare.content = node.content.map(withoutBlockIds);

  return bare;
}
