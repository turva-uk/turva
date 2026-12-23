/**
 * MarkdownEditor Component
 *
 * A rich text editor that reads and writes Markdown: a hazard's notes, a
 * safety file's documents. Built on Mantine's Tiptap integration
 * (`@mantine/tiptap`) with Tiptap's own Markdown extension, so the
 * officer sees headings, lists and emphasis as they write, and what is
 * saved is the Markdown the safety file keeps in git, readable with no
 * software beyond a text editor.
 *
 * Bold, italic, headings, lists, links and quotes, tables, and the notes
 * a template leaves as HTML comments, and nothing more: every extra
 * feature is another way for a file to carry something its Markdown
 * cannot round-trip. The list is in `extensions.ts`.
 *
 * It edits a document, or a hazard's or mitigation's narrative, given as
 * the `blocks` the server sent, and never shows Markdown. Each block
 * `classifyBlocks` proves safe opens as formatted text, and each other
 * block is a locked part, kept exactly as stored. `onDraftChange` hands
 * back what a save sends, built by `buildSave`.
 *
 * @example
 * ```tsx
 * <MarkdownEditor
 *   label="Additional narrative"
 *   blocks={detail.narrative.blocks}
 *   onDraftChange={setDraft}
 * />
 * ```
 */

import { Box, Stack } from "@mantine/core";
import { DEFAULT_LABELS, RichTextEditor } from "@mantine/tiptap";
import type { Content, Extensions, JSONContent } from "@tiptap/core";
import { Fragment, type Node as PmNode, Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { type Editor, useEditor, useEditorState } from "@tiptap/react";
import {
  cloneElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import Icon from "@/components/icons/Icon";
import {
  IconColumnInsertLeft,
  IconColumnInsertRight,
  IconColumnRemove,
  IconRowInsertBottom,
  IconRowInsertTop,
  IconRowRemove,
  IconTablePlus,
} from "@/components/icons/appIcons";
import { LAYOUT_STICKY_TOP } from "@/components/layouts/layoutConstants";
import AppTooltip from "@/components/tooltip/AppTooltip";
import { BodyText, BodyTextBold } from "@/components/typography";
import type { SavedChange } from "@/api/types";
import {
  buildSave,
  classifyBlocks,
  cleanedForPaste,
  invisibleNotice,
  DocumentIntegrityError,
  UncheckedPartsError,
  unlockedContent,
  type ClassifiedBlock,
  type EditedPart,
  type OpenedBlock,
  type SaveEntry,
} from "./blocks";
import {
  conflictOpening,
  editableContent,
  UndecidedChangesError,
  type ConflictOpening,
  type Decision,
  type DocumentConflict,
} from "./conflictEditing";
import { ConflictPartsContext, type ConflictParts } from "./conflictParts";
import ConflictSummary from "./ConflictSummary";
import FieldNotice from "@/components/message-cards/FieldNotice";
import EditorIntegrityAlert from "./EditorIntegrityAlert";
import { markdownEditorExtensions } from "./extensions";
import { EditorCalloutsContext, EditorMarksContext } from "./editorMarks";
import { LockedPartsContext, type LockedParts } from "./lockedParts";
import classes from "./MarkdownEditor.module.css";
import {
  BlockIds,
  CarriedChangeNode,
  CarriedEditNode,
  editedParts,
  LockedPartGuard,
  openingDocument,
  ProtectedBlock,
  replaceCarriedChange,
  replaceLockedPart,
  selectionCoversLockedPart,
  TheirChangeNode,
  TheirDeletionNode,
  UnlockedBlock,
} from "./protectedBlock";
import { pastedFromHtml, pasteNotice } from "./wordPaste";

/** One of the table's controls: what it says, shows and does. */
interface TableAction {
  label: string;
  icon: ReactElement;
  run: (editor: Editor) => boolean;
  can: (editor: Editor) => boolean;
}

/**
 * The rows and columns of the table the cursor is in. No merging of
 * cells: a Markdown table cannot hold a merged cell, so it would be lost
 * on saving, and the document then refused by the editor's check.
 */
const TABLE_ACTIONS: readonly TableAction[] = [
  {
    label: "Add a row above",
    icon: <IconRowInsertTop />,
    run: (e) => e.chain().focus().addRowBefore().run(),
    can: (e) => e.can().addRowBefore(),
  },
  {
    label: "Add a row below",
    icon: <IconRowInsertBottom />,
    run: (e) => e.chain().focus().addRowAfter().run(),
    can: (e) => e.can().addRowAfter(),
  },
  {
    label: "Delete the row",
    icon: <IconRowRemove />,
    run: (e) => e.chain().focus().deleteRow().run(),
    can: (e) => e.can().deleteRow(),
  },
  {
    label: "Add a column to the left",
    icon: <IconColumnInsertLeft />,
    run: (e) => e.chain().focus().addColumnBefore().run(),
    can: (e) => e.can().addColumnBefore(),
  },
  {
    label: "Add a column to the right",
    icon: <IconColumnInsertRight />,
    run: (e) => e.chain().focus().addColumnAfter().run(),
    can: (e) => e.can().addColumnAfter(),
  },
  {
    label: "Delete the column",
    icon: <IconColumnRemove />,
    run: (e) => e.chain().focus().deleteColumn().run(),
    can: (e) => e.can().deleteColumn(),
  },
];

/**
 * The table controls: the row and column ones while the cursor is in a
 * table, and one to start a table while it is not.
 */
/**
 * Takes away the browser's own tooltip from a toolbar button once it is drawn.
 * React sets the attribute again only if its value changes, and it never does.
 */
function dropBrowserTooltip(node: HTMLElement | null): void {
  node?.removeAttribute("title");
}

/**
 * A built-in toolbar button's hint, in the app's tooltip like every other.
 *
 * Mantine's own controls, such as Bold, give themselves the browser's `title`
 * tooltip, with the words of their `aria-label`, and the Link button gives no
 * way to turn it off. So the hint shows the same words in `AppTooltip`, and
 * the button's `title` is taken away once it is drawn.
 */
function ToolbarHint({
  label,
  children,
}: {
  label: string;
  children: ReactElement<{ ref?: Ref<HTMLButtonElement> }>;
}) {
  return (
    <AppTooltip label={label}>{cloneElement(children, { ref: dropBrowserTooltip })}</AppTooltip>
  );
}

function TableControls({ editor }: { editor: Editor | null }) {
  // Whether the cursor is in a table, and which actions it allows there.
  // Compared deeply, so the toolbar redraws only when either changes.
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      inTable: current?.isActive("table") ?? false,
      allowed: TABLE_ACTIONS.map((action) => (current ? action.can(current) : false)),
    }),
  });
  const inTable = state?.inTable ?? false;

  if (!editor) return null;

  if (!inTable) {
    return (
      <RichTextEditor.ControlsGroup>
        <AppTooltip label="Insert a table">
          <RichTextEditor.Control
            aria-label="Insert a table"
            onClick={() =>
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 2, withHeaderRow: true })
                .run()
            }
          >
            <Icon icon={<IconTablePlus />} size="sm" />
          </RichTextEditor.Control>
        </AppTooltip>
      </RichTextEditor.ControlsGroup>
    );
  }

  return (
    <RichTextEditor.ControlsGroup>
      {TABLE_ACTIONS.map((action, index) => (
        <AppTooltip key={action.label} label={action.label}>
          <RichTextEditor.Control
            aria-label={action.label}
            disabled={!(state?.allowed[index] ?? false)}
            onClick={() => action.run(editor)}
          >
            <Icon icon={action.icon} size="sm" />
          </RichTextEditor.Control>
        </AppTooltip>
      ))}
    </RichTextEditor.ControlsGroup>
  );
}

interface CommonProps {
  /** What the text is, shown above the editor and read by a screen reader */
  label: string;
  /** Read-only, as for somebody who may read the file but not write it */
  readOnly?: boolean;
  /**
   * Whether the safety file's own site shows underline and strikethrough,
   * as the server said when it opened the text. Only then has the toolbar
   * an Underline and a Strikethrough button, and only then do Ctrl+U,
   * Ctrl+Shift+S and typed `~~words~~` make either.
   */
  marks?: boolean;
  /**
   * Whether the safety file's own site draws a callout, such as
   * `!!! note`, as a box, as the server said when it opened the text.
   * Where it does not, `!!! note` is the words typed, and is read so.
   * True when not given, as for every file made before 21 December 2026.
   */
  callouts?: boolean;
}

/** What a document editor hands back after each change. */
export interface DocumentDraft {
  /** Whether anything has changed since the document opened. Always true after a conflict. */
  changed: boolean;
  /** How many carried-over changes still need a decision: 0 outside a conflict */
  undecided: number;
  /**
   * The entries a save sends. Throws `UncheckedPartsError`, after showing
   * an error beside each unticked box; `UndecidedChangesError`, after
   * showing an error on each carried-over change still to decide; or
   * `DocumentIntegrityError` when the save cannot be proven right. Focus
   * stays where it is: the page says how many parts need attention,
   * directly below its title, and moves focus there.
   */
  prepareSave: () => SaveEntry[];
}

/** A document, opened as the blocks the server sent. */
export interface DocumentEditorProps extends CommonProps {
  /** The blocks the server sent, or null when it cannot open the document for editing */
  blocks: readonly OpenedBlock[] | null;
  /** Called once the document opens, and after every change */
  onDraftChange: (draft: DocumentDraft) => void;
  /** Take focus as it opens: the Edit button that opened it has gone */
  autofocus?: boolean;
  /**
   * Leave out the label above the editor, where the page's title already
   * names the document. A screen reader still hears the label.
   */
  hideLabel?: boolean;
  /**
   * A taller writing area, three times an empty editor's one line, so a
   * short text such as a hazard's narrative has room and does not read as
   * a single-line field. Longer text grows past it as before.
   */
  tall?: boolean;
  /**
   * After a save met a newer version: `blocks` are the newer version's,
   * and this compares them with the person's draft. The editor opens the
   * newer version whole, with the person's changes carried over for them
   * to decide. Read once, as the editor opens.
   */
  conflict?: DocumentConflict;
}

export type MarkdownEditorProps = DocumentEditorProps;

export default function MarkdownEditor(props: MarkdownEditorProps) {
  return <DocumentEditor {...props} />;
}

/** A document opened block by block. */
function DocumentEditor({ blocks, ...props }: DocumentEditorProps) {
  // The alert shows under the page's title; the line marks where the editor would be.
  if (blocks === null)
    return (
      <>
        <EditorIntegrityAlert failure={{ kind: "cannot-open" }} />
        <BodyText>Not available.</BodyText>
      </>
    );

  return <OpenedDocument blocks={blocks} {...props} />;
}

/** The document as it opens, or why a conflict cannot be shown. */
type Opened = { classified: ClassifiedBlock[]; opening: ConflictOpening } | { failure: string };

function openDocument(
  blocks: readonly OpenedBlock[],
  conflict: DocumentConflict | undefined,
  marks: boolean,
  callouts: boolean,
): Opened {
  // Proven once, as the document opens. Classifying changes no byte.
  const classified = classifyBlocks(blocks, marks, callouts);

  if (!conflict) {
    return {
      classified,
      opening: { doc: openingDocument(classified), carried: [], theirs: [] },
    };
  }
  try {
    return { classified, opening: conflictOpening(classified, conflict) };
  } catch (error) {
    if (error instanceof DocumentIntegrityError) return { failure: error.message };
    throw error;
  }
}

function OpenedDocument({
  blocks,
  conflict,
  ...props
}: DocumentEditorProps & { blocks: readonly OpenedBlock[] }) {
  const [opened] = useState(() =>
    openDocument(blocks, conflict, props.marks ?? false, props.callouts ?? true),
  );

  if ("failure" in opened) {
    return (
      <>
        <EditorIntegrityAlert failure={{ kind: "cannot-compare", detail: opened.failure }} />
        <BodyText>Not available.</BodyText>
      </>
    );
  }

  return (
    <OpenedDocumentEditor
      {...props}
      classified={opened.classified}
      opening={opened.opening}
      // A conflict stays one even when Turva could not say who saved.
      commits={conflict ? (conflict.changes?.commits ?? []) : null}
    />
  );
}

const DOCUMENT_EXTENSIONS: Extensions = [
  BlockIds,
  ProtectedBlock,
  UnlockedBlock,
  LockedPartGuard,
  CarriedChangeNode,
  CarriedEditNode,
  TheirChangeNode,
  TheirDeletionNode,
];

interface OpenedDocumentEditorProps extends Omit<DocumentEditorProps, "blocks" | "conflict"> {
  classified: readonly ClassifiedBlock[];
  opening: ConflictOpening;
  /** After a conflict, the saves made since the person opened the document; otherwise null */
  commits: readonly SavedChange[] | null;
}

function OpenedDocumentEditor({
  label,
  classified,
  opening,
  commits,
  onDraftChange,
  readOnly = false,
  autofocus = false,
  hideLabel = false,
  tall = false,
  marks = false,
  callouts = true,
}: OpenedDocumentEditorProps) {
  const inConflict = commits !== null;
  const byId = useMemo(
    () => new Map(classified.map((each) => [each.block.id, each])),
    [classified],
  );
  const [decisions, setDecisions] = useState<ReadonlyMap<number, Decision>>(new Map());
  const decisionsRef = useRef(decisions);
  const pendingFocus = useRef(new Set<number>());
  const [focusVersion, setFocusVersion] = useState(0);
  // Set once a save is refused for an undecided change, so each card still
  // undecided says so in red, as a form's field clash does.
  const [saveTried, setSaveTried] = useState(false);
  const [checked, setCheckedParts] = useState<ReadonlySet<number>>(new Set());
  const [errors, setErrors] = useState<ReadonlySet<number>>(new Set());
  const checkedRef = useRef(checked);
  const deleted = useRef(new Set<number>());
  // Whether the document differs from the one that opened. Worked out
  // afresh on each update, so typing and deleting the same words, or
  // putting back an unlocked part, leaves it unchanged, and the editor's
  // own empty line after a closing list or table, which saves as nothing,
  // is not a change. Unlocking or deleting a part changes the document.
  const textChanged = useRef(false);
  const openedDoc = useRef<PmNode | null>(null);
  const editorRef = useRef<Editor | null>(null);
  // The latest callback, so a parent passing a new one on every render
  // is not told again, and does not render again, because of it.
  const onDraftChangeRef = useRef(onDraftChange);

  useLayoutEffect(() => {
    onDraftChangeRef.current = onDraftChange;
  }, [onDraftChange]);

  const undecided = useCallback(
    () =>
      opening.carried.filter(
        (change) => (decisionsRef.current.get(change.id) ?? "undecided") === "undecided",
      ).length,
    [opening],
  );

  const report = useCallback(() => {
    onDraftChangeRef.current({
      // After a conflict, the newer version is not what the person sent.
      changed: inConflict || textChanged.current,
      undecided: undecided(),
      prepareSave: () => {
        const editor = editorRef.current;

        if (!editor) {
          throw new DocumentIntegrityError("Nothing was saved. The editor has not opened.");
        }

        const left = undecided();

        // Every carried-over change is decided, one by one, before a save.
        // The page says how many need attention, directly below its title,
        // and moves focus there; each change shows its own error.
        if (left > 0) {
          setSaveTried(true);
          throw new UndecidedChangesError(left);
        }

        // The newer version's locked parts an edited change replaced were
        // deleted by the person's draft, on purpose. One the person's own
        // version kept, as a clash's may, is in the editor still.
        const replaced = opening.carried
          .filter((change) => decisionsRef.current.get(change.id) === "edited")
          .flatMap((change) => {
            const kept = new Set(
              change.entries.flatMap((entry) => ("kept" in entry ? [entry.kept] : [])),
            );

            return change.covers.filter((each) => !each.editable && !kept.has(each.block.id));
          })
          .map((each) => each.block.id);

        try {
          return buildSave(classified, {
            parts: editedParts(editor.getJSON(), checkedRef.current, (changeId) =>
              carriedParts(opening, changeId, decisionsRef.current),
            ),
            deleted: [...deleted.current, ...replaced],
            marks,
            callouts,
          });
        } catch (error) {
          if (error instanceof UncheckedPartsError) setErrors(new Set(error.blocks));
          throw error;
        }
      },
    });
  }, [classified, opening, inConflict, undecided]);

  const editor = useMarkdownEditor({
    label,
    readOnly,
    content: opening.doc,
    contentType: "json",
    extensions: DOCUMENT_EXTENSIONS,
    marks,
    onUpdate: (current) => {
      textChanged.current = !sameDocument(current.state.doc, openedDoc.current);
      report();
    },
  });

  useLayoutEffect(() => {
    editorRef.current = editor.editor;
    // The document as it opened, before any transaction: the editor adds
    // its empty closing line on the first one.
    openedDoc.current = editor.editor?.state.doc ?? null;
  }, [editor.editor]);

  useEffect(() => {
    // Once, as it opens, at the top: where the person was reading.
    if (autofocus) editor.editor?.commands.focus("start", { scrollIntoView: false });
  }, [autofocus, editor.editor]);

  useEffect(() => {
    report();
  }, [report]);

  const setChecked = useCallback(
    (id: number, next: boolean) => {
      if (readOnly) return;

      const updated = new Set(checkedRef.current);

      if (next) updated.add(id);
      else updated.delete(id);
      checkedRef.current = updated;
      setCheckedParts(updated);
      if (next) {
        setErrors((current) => new Set([...current].filter((each) => each !== id)));
      }
      report();
    },
    [readOnly, report],
  );

  const parts = useMemo<LockedParts>(
    () => ({
      readOnly,
      block: (id) => byId.get(id),
      checked,
      errors,
      unlock: (id) => {
        const from = byId.get(id);

        if (!editor.editor || !from || readOnly) return;

        const at = replaceLockedPart(editor.editor, id, {
          type: "unlockedBlock",
          attrs: { blockId: id },
          content: unlockedContent(from.block.text, from.block.structure, marks, callouts),
        });

        // Into the edited copy: the button that was pressed has gone.
        // One step into the part, and one into its first block. It is
        // already where the person was looking, so nothing scrolls.
        if (at !== null) editor.editor.commands.focus(at + 2, { scrollIntoView: false });
      },
      remove: (id) => {
        if (!editor.editor || readOnly) return;
        deleted.current.add(id);
        replaceLockedPart(editor.editor, id, null);
      },
      putBack: (id) => {
        if (!editor.editor || readOnly) return;
        setChecked(id, false);
        setErrors((current) => new Set([...current].filter((each) => each !== id)));
        replaceLockedPart(editor.editor, id, {
          type: "protectedBlock",
          attrs: { blockId: id },
        });
      },
      setChecked,
    }),
    [readOnly, byId, checked, errors, editor.editor, setChecked],
  );

  const decide = useCallback(
    (id: number, decision: Decision) => {
      const updated = new Map(decisionsRef.current);

      updated.set(id, decision);
      decisionsRef.current = updated;
      setDecisions(updated);
      report();
    },
    [report],
  );

  /** Back to a change as it was carried over, if it was being edited: the edits go. */
  const leaveEdit = useCallback(
    (id: number) => {
      if (!editor.editor || decisionsRef.current.get(id) !== "edited") return;

      replaceCarriedChange(editor.editor, id, {
        type: "carriedChange",
        attrs: { changeId: id },
      });
    },
    [editor.editor],
  );

  const askFocus = useCallback((id: number) => {
    pendingFocus.current.add(id);
    setFocusVersion((version) => version + 1);
  }, []);

  const conflictParts = useMemo<ConflictParts>(
    () => ({
      readOnly,
      carried: (id) => opening.carried[id],
      theirs: (id) => opening.theirs[id],
      decision: (id) => decisions.get(id) ?? "undecided",
      saveTried,
      commit: (index) => (index === null ? null : (commits?.[index] ?? null)),
      focusVersion,
      takeFocus: (id) => pendingFocus.current.delete(id),
      keep: (id) => {
        if (readOnly) return;
        leaveEdit(id);
        decide(id, "kept");
        // The part may be drawn again: focus back to the choice made.
        askFocus(id);
      },
      drop: (id) => {
        if (readOnly) return;
        leaveEdit(id);
        decide(id, "dropped");
        askFocus(id);
      },
      edit: (id) => {
        const change = opening.carried[id];

        if (readOnly || !editor.editor || !change?.editable) return;
        if (decisionsRef.current.get(id) === "edited") return;

        const at = replaceCarriedChange(editor.editor, id, {
          type: "carriedEdit",
          attrs: { changeId: id },
          // What the person wrote, for a clash as for a change of their own.
          content: editableContent(change, unlockedContent),
        });

        decide(id, "edited");
        // Into the change's first part, to edit it.
        if (at !== null) editor.editor.commands.focus(at + 2, { scrollIntoView: false });
      },
    }),
    [
      readOnly,
      opening,
      decisions,
      saveTried,
      commits,
      focusVersion,
      decide,
      askFocus,
      leaveEdit,
      editor.editor,
    ],
  );

  const summary =
    commits === null ? undefined : (
      <ConflictSummary
        commits={commits}
        undecided={
          opening.carried.filter(
            (change) => (decisions.get(change.id) ?? "undecided") === "undecided",
          ).length
        }
      />
    );

  return (
    <EditorMarksContext.Provider value={marks}>
      <EditorCalloutsContext.Provider value={callouts}>
        <LockedPartsContext.Provider value={parts}>
          <ConflictPartsContext.Provider value={conflictParts}>
            <EditorFrame
              label={label}
              readOnly={readOnly}
              hideLabel={hideLabel}
              tall={tall}
              marks={marks}
              summary={summary}
              {...editor}
            />
          </ConflictPartsContext.Provider>
        </LockedPartsContext.Provider>
      </EditorCalloutsContext.Provider>
    </EditorMarksContext.Provider>
  );
}

/**
 * The parts a carried-over change saves as: what the person sent, when
 * kept, or the newer version's parts, when dropped. An undecided one has
 * none, and the save was refused before this is asked.
 */
function carriedParts(
  opening: ConflictOpening,
  changeId: number,
  decisions: ReadonlyMap<number, Decision>,
): EditedPart[] {
  const change = opening.carried[changeId];
  const decision = decisions.get(changeId) ?? "undecided";

  if (change && decision === "kept") {
    return [
      {
        carried: {
          entries: change.entries,
          covers: change.covers.map((each) => each.block.id),
        },
      },
    ];
  }
  if (change && decision === "dropped") {
    return change.covers.map(({ block, content }) =>
      content === null ? { id: block.id } : { id: block.id, content },
    );
  }

  throw new DocumentIntegrityError(
    "Nothing was saved. A change carried over from your draft has no decision.",
  );
}

/**
 * Whether two documents hold the same parts, leaving out new empty
 * paragraphs: a save stores nothing for one, so it is not a change.
 */
function sameDocument(doc: PmNode, opened: PmNode | null): boolean {
  if (!opened) return false;

  const current = withoutBlankLines(doc);
  const before = withoutBlankLines(opened);

  return (
    current.length === before.length &&
    current.every((node, index) => {
      const other = before[index];

      return other !== undefined && node.eq(other);
    })
  );
}

/** A document's top-level parts, without the empty paragraphs no part came from. */
function withoutBlankLines(doc: PmNode): PmNode[] {
  const parts: PmNode[] = [];

  doc.forEach((node) => {
    const blank =
      node.type.name === "paragraph" && node.attrs["blockId"] == null && node.childCount === 0;

    if (!blank) parts.push(node);
  });

  return parts;
}

interface MarkdownEditorOptions {
  label: string;
  readOnly: boolean;
  content: Content;
  contentType: "markdown" | "json";
  /** Added to the editor's own, for a document's locked parts */
  extensions: Extensions;
  /** Underline and strikethrough, where the file's site shows them */
  marks: boolean;
  onUpdate: (editor: Editor) => void;
}

/** The editor itself, with its guards on pasting and dropping. */
function useMarkdownEditor({
  label,
  readOnly,
  content,
  contentType,
  extensions,
  marks,
  onUpdate,
}: MarkdownEditorOptions): { editor: Editor | null; clipboardNotice: ClipboardNotice | null } {
  const [clipboardNotice, setClipboardNotice] = useState<ClipboardNotice | null>(null);
  const editor = useEditor({
    extensions: [...markdownEditorExtensions({ marks }), ...extensions],
    content,
    contentType,
    editable: !readOnly,
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        "aria-readonly": String(readOnly),
        role: "textbox",
      },
      handleDOMEvents: {
        // Intercept before ProseMirror parses clipboard HTML into elements:
        // even a detached image can fetch an unapproved network resource.
        paste: (view, event) => {
          event.preventDefault();
          if (readOnly || !view.editable) return true;
          if (selectionCoversLockedPart(view.state)) {
            setClipboardNotice({
              title: "Nothing was pasted",
              description:
                "A locked part cannot be pasted over: put the cursor in the text, then paste again.",
            });

            return true;
          }

          // Formatted content, as from Word, through the allowlist: built
          // as the editor's own nodes, never parsed by the editor as HTML.
          const html = event.clipboardData?.getData("text/html") ?? "";
          const formatted = html ? pastedFromHtml(html) : null;

          if (formatted && insertBlocks(view, formatted.content)) {
            setClipboardNotice({
              title: "Pasted with its formatting",
              description: sentences(
                pasteNotice(formatted),
                invisibleNotice(formatted.removedInvisible),
              ),
            });

            return true;
          }

          const pasted = event.clipboardData?.getData("text/plain") ?? "";
          if (pasted) {
            const { text, removedInvisible } = cleanedForPaste(pasted);
            const hidden = invisibleNotice(removedInvisible);

            if (html) {
              setClipboardNotice({
                title: "Pasted as plain text",
                description: sentences("Review its formatting before saving.", hidden),
              });
            } else if (hidden) {
              setClipboardNotice({
                title: "Pasted with hidden characters taken out",
                description: hidden,
              });
            }

            // Do not pass HTML or arbitrary editor-specific clipboard metadata
            // to extensions through the original ClipboardEvent.
            if (text) view.pasteText(text);
          } else {
            setClipboardNotice({
              title: "Nothing was inserted",
              description: "Paste plain text. Images and embedded content are not supported.",
            });
          }
          return true;
        },
        drop: (view, event) => {
          if (readOnly || !view.editable) {
            event.preventDefault();
            return true;
          }
          if (view.dragging) return false;
          event.preventDefault();
          if (!readOnly)
            setClipboardNotice({
              title: "Nothing was inserted",
              description: "Paste plain text instead of dropping external content.",
            });
          return true;
        },
      },
    },
    onUpdate: ({ editor: changed }) => {
      if (!readOnly && changed.isEditable) onUpdate(changed);
    },
  });

  // useEditor intentionally preserves its previous editable flag when options
  // change. Apply revocation before paint, without emitting a content update.
  useLayoutEffect(() => {
    editor?.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  return { editor, clipboardNotice };
}

/**
 * Put blocks where the selection is, as one step. A paragraph at either
 * end joins the text round it, as typing would. Returns false, and changes
 * nothing, when the blocks do not fit the editor's schema.
 */
function insertBlocks(view: EditorView, content: readonly JSONContent[]): boolean {
  try {
    const nodes = content.map((each) => {
      const node = view.state.schema.nodeFromJSON(each);

      node.check();

      return node;
    });
    const openStart = nodes[0]?.type.name === "paragraph" ? 1 : 0;
    const openEnd = nodes.at(-1)?.type.name === "paragraph" ? 1 : 0;

    view.dispatch(
      view.state.tr
        .replaceSelection(new Slice(Fragment.fromArray(nodes), openStart, openEnd))
        .scrollIntoView(),
    );

    return true;
  } catch {
    return false;
  }
}

/** What a paste or drop did, said beside the editor: what happened, then why or what next. */
interface ClipboardNotice {
  /** What happened, in a few words */
  title: string;
  /** Why, or what to do next */
  description: string;
}

/** Sentences joined into one explanation, leaving out any that are missing. */
function sentences(...parts: (string | null)[]): string {
  return parts.filter((part): part is string => part !== null && part !== "").join(" ");
}

interface EditorFrameProps {
  label: string;
  readOnly: boolean;
  hideLabel?: boolean;
  tall?: boolean;
  /** Underline and strikethrough buttons, where the file's site shows them */
  marks: boolean;
  /** Kept in view at the top, with the toolbar, such as a conflict's summary */
  summary?: ReactNode;
  editor: Editor | null;
  clipboardNotice: ClipboardNotice | null;
}

/** The label, any notice about a paste, the toolbar and the editor. */
function EditorFrame({
  label,
  readOnly,
  hideLabel = false,
  tall = false,
  marks,
  editor,
  clipboardNotice,
  summary,
}: EditorFrameProps) {
  return (
    <Stack gap="xs">
      {!hideLabel && <BodyTextBold>{label}</BodyTextBold>}
      {/* With no toolbar to keep it in view, it sits above the document. */}
      {readOnly && summary}
      {/* About this editor alone, so it sits with it, smaller than the
          page's own result below its title. */}
      {clipboardNotice && (
        <FieldNotice title={clipboardNotice.title} description={clipboardNotice.description} />
      )}
      <RichTextEditor editor={editor} className={classes.editor}>
        {!readOnly && (
          // Sticky, so a long document can be formatted, and its tables
          // changed, far below the top without scrolling back up. It
          // sticks to the very top of the page's scrolling area, which is
          // below the ribbon, and goes with the editor once scrolled past.
          <RichTextEditor.Toolbar
            sticky
            stickyOffset={LAYOUT_STICKY_TOP}
            className={classes.toolbar}
          >
            {summary && <Box w="100%">{summary}</Box>}
            <RichTextEditor.ControlsGroup>
              <ToolbarHint label={DEFAULT_LABELS.boldControlLabel}>
                <RichTextEditor.Bold />
              </ToolbarHint>
              <ToolbarHint label={DEFAULT_LABELS.italicControlLabel}>
                <RichTextEditor.Italic />
              </ToolbarHint>
              {marks && (
                <ToolbarHint label={DEFAULT_LABELS.underlineControlLabel}>
                  <RichTextEditor.Underline />
                </ToolbarHint>
              )}
              {marks && (
                <ToolbarHint label={DEFAULT_LABELS.strikeControlLabel}>
                  <RichTextEditor.Strikethrough />
                </ToolbarHint>
              )}
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
              <ToolbarHint label={DEFAULT_LABELS.h2ControlLabel}>
                <RichTextEditor.H2 />
              </ToolbarHint>
              <ToolbarHint label={DEFAULT_LABELS.h3ControlLabel}>
                <RichTextEditor.H3 />
              </ToolbarHint>
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
              <ToolbarHint label={DEFAULT_LABELS.bulletListControlLabel}>
                <RichTextEditor.BulletList />
              </ToolbarHint>
              <ToolbarHint label={DEFAULT_LABELS.orderedListControlLabel}>
                <RichTextEditor.OrderedList />
              </ToolbarHint>
              <ToolbarHint label={DEFAULT_LABELS.blockquoteControlLabel}>
                <RichTextEditor.Blockquote />
              </ToolbarHint>
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
              <ToolbarHint label={DEFAULT_LABELS.linkControlLabel}>
                <RichTextEditor.Link disableTooltips />
              </ToolbarHint>
              <ToolbarHint label={DEFAULT_LABELS.unlinkControlLabel}>
                <RichTextEditor.Unlink />
              </ToolbarHint>
            </RichTextEditor.ControlsGroup>
            <TableControls editor={editor} />
          </RichTextEditor.Toolbar>
        )}
        <RichTextEditor.Content
          className={classes.content}
          data-tall={tall || undefined}
          data-testid="editor-writing-area"
        />
      </RichTextEditor>
    </Stack>
  );
}
