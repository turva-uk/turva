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
 * It edits one of two things, and never shows Markdown in either:
 *
 * - **A narrative**, one whole field, given as `value`. It opens as
 *   formatted text only when `classifyField` proves the editor keeps it
 *   exactly. Otherwise it is one locked part, changed only by unlocking it.
 * - **A document**, given as the `blocks` the server sent. Each block
 *   `classifyBlocks` proves safe opens as formatted text, and each other
 *   block is a locked part, kept exactly as stored. `onDraftChange` hands
 *   back what a save sends, built by `buildSave`.
 *
 * @example
 * ```tsx
 * <MarkdownEditor
 *   label="Additional narrative"
 *   value={text}
 *   onChange={setText}
 * />
 * ```
 */

import { Alert, Box, Stack } from "@mantine/core";
import { RichTextEditor } from "@mantine/tiptap";
import type { Content, Extensions, JSONContent } from "@tiptap/core";
import { Fragment, type Node as PmNode, Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { type Editor, useEditor, useEditorState } from "@tiptap/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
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
import { BodyTextBold } from "@/components/typography";
import { TextComparison } from "@/components/text-panel";
import type { Commit } from "@/api/types";
import {
  buildSave,
  classifyBlocks,
  classifyField,
  cleanedForPaste,
  DocumentIntegrityError,
  lostWords,
  sameLines,
  UncheckedPartsError,
  unlockedContent,
  unlockedMarkdown,
  type ClassifiedBlock,
  type EditedPart,
  type OpenedBlock,
  type SaveEntry,
} from "./blocks";
import {
  conflictOpening,
  clashEditContent,
  editableContent,
  UndecidedChangesError,
  type ConflictOpening,
  type Decision,
  type DocumentConflict,
} from "./conflictEditing";
import { ConflictPartsContext, type ConflictParts } from "./conflictParts";
import ConflictSummary from "./ConflictSummary";
import EditorIntegrityAlert from "./EditorIntegrityAlert";
import { markdownEditorExtensions } from "./extensions";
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
import ProtectedPart from "./ProtectedPart";
import { structureOf } from "./structure";
import { OriginalCopy } from "./UnlockedBlock";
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
        <RichTextEditor.Control
          aria-label="Insert a table"
          title="Insert a table"
          onClick={() =>
            editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()
          }
        >
          <Icon icon={<IconTablePlus />} size="sm" />
        </RichTextEditor.Control>
      </RichTextEditor.ControlsGroup>
    );
  }

  return (
    <RichTextEditor.ControlsGroup>
      {TABLE_ACTIONS.map((action, index) => (
        <RichTextEditor.Control
          key={action.label}
          aria-label={action.label}
          title={action.label}
          disabled={!(state?.allowed[index] ?? false)}
          onClick={() => action.run(editor)}
        >
          <Icon icon={action.icon} size="sm" />
        </RichTextEditor.Control>
      ))}
    </RichTextEditor.ControlsGroup>
  );
}

interface CommonProps {
  /** What the text is, shown above the editor and read by a screen reader */
  label: string;
  /** Read-only, as for somebody who may read the file but not write it */
  readOnly?: boolean;
}

/** A narrative: one whole field of Markdown, such as a hazard's. */
export interface NarrativeEditorProps extends CommonProps {
  /** Initial Markdown for this mounted draft. Key/remount only when intentionally opening another document/version. */
  value: string;
  /** Called with the Markdown after every change */
  onChange: (markdown: string) => void;
  /**
   * Called with true when the narrative is unlocked and its "I have
   * checked this part" box is not ticked, and false once it is ticked or
   * the original is put back. A form must not send the narrative while
   * the last call said true.
   */
  onNeedsCheckChange?: (needsCheck: boolean) => void;
  /** Shown beside the tick box, such as when a save was tried with it unticked */
  checkError?: string;
}

/** What a document editor hands back after each change. */
export interface DocumentDraft {
  /** Whether anything has changed since the document opened. Always true after a conflict. */
  changed: boolean;
  /** How many carried-over changes still need a decision: 0 outside a conflict */
  undecided: number;
  /**
   * The entries a save sends. Throws `UncheckedPartsError`, after showing
   * an error beside each unticked box and moving to the first;
   * `UndecidedChangesError`, after moving to the first carried-over change
   * still to decide; or `DocumentIntegrityError` when the save cannot be
   * proven right.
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
   * After a save met a newer version: `blocks` are the newer version's,
   * and this compares them with the person's draft. The editor opens the
   * newer version whole, with the person's changes carried over for them
   * to decide. Read once, as the editor opens.
   */
  conflict?: DocumentConflict;
}

export type MarkdownEditorProps = NarrativeEditorProps | DocumentEditorProps;

export default function MarkdownEditor(props: MarkdownEditorProps) {
  return "blocks" in props ? <DocumentEditor {...props} /> : <NarrativeEditor {...props} />;
}

/** The narrative as it opened, and whether the editor may show it formatted. */
function NarrativeEditor(props: NarrativeEditorProps) {
  const { label, onChange, onNeedsCheckChange, checkError, readOnly = false } = props;
  // A parent acknowledging onChange must not reopen/reparse the draft on each
  // keystroke, reset undo history or replace a retained clinical judgement.
  const [opened] = useState(() => ({
    source: props.value,
    editable: classifyField(props.value).editable,
  }));
  const [unlocked, setUnlocked] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const reading = useMemo(() => structureOf(opened.source), [opened.source]);
  const lost = useMemo(
    () => (unlocked === null ? [] : lostWords(opened.source, reading)),
    [unlocked, opened.source, reading],
  );

  if (opened.editable) {
    return (
      <RichMarkdownEditor
        label={label}
        value={opened.source}
        onChange={onChange}
        readOnly={readOnly}
      />
    );
  }

  if (unlocked === null) {
    return (
      <Stack gap="xs">
        <BodyTextBold>{label}</BodyTextBold>
        <ProtectedPart
          text={opened.source}
          reading={reading}
          readOnly={readOnly}
          onUnlock={() => {
            // What the editor holds is what is saved: the converted copy,
            // from the moment it is shown, not the stored text.
            const written = unlockedMarkdown(opened.source);

            setUnlocked(written);
            setChecked(false);
            onChange(written);
            onNeedsCheckChange?.(true);
          }}
        />
      </Stack>
    );
  }

  return (
    <Stack gap="xs" data-unlocked-narrative="">
      <BodyTextBold>{label}</BodyTextBold>
      <TextComparison
        original={<OriginalCopy text={opened.source} lost={lost} />}
        edited={
          <RichMarkdownEditor
            label={label}
            value={unlocked}
            onChange={onChange}
            readOnly={readOnly}
            hideLabel
            autofocus
          />
        }
        checked={checked}
        readOnly={readOnly}
        required
        onCheckedChange={(next) => {
          setChecked(next);
          onNeedsCheckChange?.(!next);
        }}
        error={checkError}
        onPutBack={() => {
          setUnlocked(null);
          setChecked(false);
          onChange(opened.source);
          onNeedsCheckChange?.(false);
        }}
      />
    </Stack>
  );
}

/** A document opened block by block. */
function DocumentEditor({ blocks, ...props }: DocumentEditorProps) {
  if (blocks === null) return <EditorIntegrityAlert failure={{ kind: "cannot-open" }} />;

  return <OpenedDocument blocks={blocks} {...props} />;
}

/** The document as it opens, or why a conflict cannot be shown. */
type Opened = { classified: ClassifiedBlock[]; opening: ConflictOpening } | { failure: string };

function openDocument(blocks: readonly OpenedBlock[], conflict?: DocumentConflict): Opened {
  // Proven once, as the document opens. Classifying changes no byte.
  const classified = classifyBlocks(blocks);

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
  const [opened] = useState(() => openDocument(blocks, conflict));

  if ("failure" in opened) {
    return (
      <EditorIntegrityAlert failure={{ kind: "cannot-compare", detail: opened.failure }} />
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
  commits: readonly Commit[] | null;
}

function OpenedDocumentEditor({
  label,
  classified,
  opening,
  commits,
  onDraftChange,
  readOnly = false,
  autofocus = false,
}: OpenedDocumentEditorProps) {
  const inConflict = commits !== null;
  const byId = useMemo(
    () => new Map(classified.map((each) => [each.block.id, each])),
    [classified],
  );
  const [decisions, setDecisions] = useState<ReadonlyMap<number, Decision>>(new Map());
  const decisionsRef = useRef(decisions);
  const pendingFocus = useRef(new Set<number>());
  // The carried-over change "Next decision" last moved to: pressing it
  // takes focus to the button, so where focus is cannot say.
  const lastVisited = useRef<number | null>(null);
  const [focusVersion, setFocusVersion] = useState(0);
  const [checked, setCheckedParts] = useState<ReadonlySet<number>>(new Set());
  const [errors, setErrors] = useState<ReadonlySet<number>>(new Set());
  const checkedRef = useRef(checked);
  const [markdown, setMarkdown] = useState<ReadonlyMap<number, string>>(new Map());
  const markdownRef = useRef(markdown);
  const [editingMarkdown, setEditingMarkdown] = useState<ReadonlySet<number>>(new Set());
  const editingMarkdownRef = useRef(editingMarkdown);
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
      // A part's edited Markdown is kept beside the document, not in it.
      // After a conflict, the newer version is not what the person sent.
      changed: inConflict || textChanged.current || markdownRef.current.size > 0,
      undecided: undecided(),
      prepareSave: () => {
        const editor = editorRef.current;

        if (!editor) {
          throw new DocumentIntegrityError("Nothing was saved. The editor has not opened.");
        }

        const left = undecided();

        // Every carried-over change is decided, one by one, before a save.
        if (left > 0) {
          lastVisited.current = focusNextUndecided(editor, null);
          throw new UndecidedChangesError(left);
        }

        const open = [...editingMarkdownRef.current];

        // Markdown still in its text box is neither kept nor thrown away
        // until the person says which.
        if (open.length > 0) {
          focusOpenMarkdown(editor, open);
          throw new DocumentIntegrityError(
            'Nothing was saved. Choose "Done" or "Cancel" under the Markdown you are editing, then save again.',
            open,
          );
        }

        // The newer version's locked parts an edited change replaced were
        // deleted by the person's draft, on purpose.
        // A clash being edited holds the newer version's parts themselves.
        const replaced = opening.carried
          .filter(
            (change) =>
              change.clash === null && decisionsRef.current.get(change.id) === "edited",
          )
          .flatMap((change) => change.covers.filter((each) => !each.editable))
          .map((each) => each.block.id);

        try {
          return buildSave(classified, {
            parts: editedParts(
              editor.getJSON(),
              checkedRef.current,
              markdownRef.current,
              (changeId) => carriedParts(opening, changeId, decisionsRef.current),
            ),
            deleted: [...deleted.current, ...replaced],
          });
        } catch (error) {
          if (error instanceof UncheckedPartsError) {
            setErrors(new Set(error.blocks));
            focusFirstUnchecked(editor, error.blocks);
          }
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

  const setEditing = useCallback((id: number, open: boolean) => {
    const updated = new Set(editingMarkdownRef.current);

    if (open) updated.add(id);
    else updated.delete(id);
    editingMarkdownRef.current = updated;
    setEditingMarkdown(updated);
  }, []);

  const setEdited = useCallback((id: number, text: string | null) => {
    const updated = new Map(markdownRef.current);

    if (text === null) updated.delete(id);
    else updated.set(id, text);
    markdownRef.current = updated;
    setMarkdown(updated);
  }, []);

  const parts = useMemo<LockedParts>(
    () => ({
      readOnly,
      block: (id) => byId.get(id),
      checked,
      errors,
      markdown,
      editingMarkdown,
      editMarkdown: (id) => {
        if (readOnly || !byId.has(id)) return;
        setEditing(id, true);
      },
      finishMarkdown: (id, text) => {
        const from = byId.get(id);

        setEditing(id, false);
        if (readOnly || text === null || !from) return;
        // Markdown just as it was stored is no edit at all.
        setEdited(id, sameLines(text, from.block.text) ? null : text);
        // What was ticked was the Markdown before this edit.
        setChecked(id, false);
      },
      unlock: (id) => {
        const from = byId.get(id);

        if (!editor.editor || !from || readOnly) return;

        const at = replaceLockedPart(editor.editor, id, {
          type: "unlockedBlock",
          attrs: { blockId: id },
          content: unlockedContent(from.block.text),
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
        if (markdownRef.current.has(id)) {
          // Still a locked part: only its Markdown is thrown away.
          setEdited(id, null);
          report();

          return;
        }
        replaceLockedPart(editor.editor, id, {
          type: "protectedBlock",
          attrs: { blockId: id },
        });
      },
      setChecked,
    }),
    [
      readOnly,
      byId,
      checked,
      errors,
      markdown,
      editingMarkdown,
      editor.editor,
      setChecked,
      setEditing,
      setEdited,
      report,
    ],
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
      commit: (index) => (index === null ? null : (commits?.[index] ?? null)),
      focusVersion,
      takeFocus: (id) => pendingFocus.current.delete(id),
      keep: (id) => {
        if (readOnly) return;
        decide(id, "kept");
        // The button pressed has gone: on to "Change decision".
        askFocus(id);
      },
      drop: (id) => {
        if (readOnly) return;
        decide(id, "dropped");
        askFocus(id);
      },
      edit: (id) => {
        const change = opening.carried[id];

        if (readOnly || !editor.editor || !change?.editable) return;

        const at = replaceCarriedChange(editor.editor, id, {
          type: "carriedEdit",
          attrs: { changeId: id },
          // A clash opens the newer version's parts; a change of the
          // person's own, what they wrote.
          content: change.clash
            ? clashEditContent(change)
            : editableContent(change, unlockedContent),
        });

        decide(id, "edited");
        // Into the change's first part: the button pressed has gone.
        if (at !== null) editor.editor.commands.focus(at + 2, { scrollIntoView: false });
      },
      changeDecision: (id) => {
        if (readOnly || !editor.editor) return;
        if (decisionsRef.current.get(id) === "edited") {
          // Back to the change as it was carried over: the edits go.
          replaceCarriedChange(editor.editor, id, {
            type: "carriedChange",
            attrs: { changeId: id },
          });
        }
        decide(id, "undecided");
        askFocus(id);
      },
    }),
    [readOnly, opening, decisions, commits, focusVersion, decide, askFocus, editor.editor],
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
        onNextDecision={() => {
          if (editor.editor) {
            lastVisited.current = focusNextUndecided(
              editor.editor,
              changeHolding(document.activeElement) ?? lastVisited.current,
            );
          }
        }}
      />
    );

  return (
    <LockedPartsContext.Provider value={parts}>
      <ConflictPartsContext.Provider value={conflictParts}>
        <EditorFrame label={label} readOnly={readOnly} summary={summary} {...editor} />
      </ConflictPartsContext.Provider>
    </LockedPartsContext.Provider>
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
 * Move onto the first button of the next carried-over change still to
 * decide after the change `after`, or the first such change. Changes are
 * numbered in document order. Returns the change moved to, or null.
 */
function focusNextUndecided(editor: Editor, after: number | null): number | null {
  const waiting = [
    ...editor.view.dom.querySelectorAll<HTMLElement>(
      '[data-carried-change][data-decision="undecided"]',
    ),
  ];
  const next =
    waiting.find((each) => after === null || Number(each.dataset["carriedChange"]) > after) ??
    waiting[0];

  next?.querySelector("button")?.focus();

  return next ? Number(next.dataset["carriedChange"]) : null;
}

/** The carried-over change an element sits in, or null. */
function changeHolding(element: Element | null): number | null {
  const change = element?.closest<HTMLElement>("[data-carried-change]");

  return change ? Number(change.dataset["carriedChange"]) : null;
}

/** Move to the first unticked box, as a form moves to its first error. */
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

function focusFirstUnchecked(editor: Editor, ids: readonly number[]): void {
  const [first] = ids;

  if (first === undefined) return;

  const part = String(first);

  editor.view.dom
    .querySelector<HTMLInputElement>(
      `[data-unlocked-part="${part}"] input[type="checkbox"], [data-locked-part="${part}"] input[type="checkbox"]`,
    )
    ?.focus();
}

/** Move to the first Markdown text box still open. */
function focusOpenMarkdown(editor: Editor, ids: readonly number[]): void {
  const [first] = ids;

  if (first === undefined) return;

  editor.view.dom
    .querySelector<HTMLTextAreaElement>(`[data-locked-part="${String(first)}"] textarea`)
    ?.focus();
}

interface RichMarkdownEditorProps {
  label: string;
  value: string;
  onChange: (markdown: string) => void;
  readOnly?: boolean;
  /** The label is shown elsewhere, such as above an unlocked narrative */
  hideLabel?: boolean;
  /** Take focus as it opens, as an unlocked narrative does: the button pressed has gone */
  autofocus?: boolean;
}

function RichMarkdownEditor({
  label,
  value,
  onChange,
  readOnly = false,
  hideLabel = false,
  autofocus = false,
}: RichMarkdownEditorProps) {
  const editor = useMarkdownEditor({
    label,
    readOnly,
    content: value,
    contentType: "markdown",
    extensions: [],
    onUpdate: (changed) => onChange(changed.getMarkdown()),
  });
  const opened = editor.editor;

  useEffect(() => {
    // Once, as it opens: the editor is where the person was looking.
    if (autofocus) opened?.commands.focus("start", { scrollIntoView: false });
  }, [autofocus, opened]);

  return <EditorFrame label={label} readOnly={readOnly} hideLabel={hideLabel} {...editor} />;
}

interface MarkdownEditorOptions {
  label: string;
  readOnly: boolean;
  content: Content;
  contentType: "markdown" | "json";
  /** Added to the editor's own, for a document's locked parts */
  extensions: Extensions;
  onUpdate: (editor: Editor) => void;
}

/** The editor itself, with its guards on pasting and dropping. */
function useMarkdownEditor({
  label,
  readOnly,
  content,
  contentType,
  extensions,
  onUpdate,
}: MarkdownEditorOptions): { editor: Editor | null; clipboardNotice: string } {
  const [clipboardNotice, setClipboardNotice] = useState("");
  const editor = useEditor({
    extensions: [...markdownEditorExtensions(), ...extensions],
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
            setClipboardNotice(
              "Nothing was pasted. A locked part cannot be pasted over: put the cursor in the text, then paste again.",
            );

            return true;
          }

          // Formatted content, as from Word, through the allowlist: built
          // as the editor's own nodes, never parsed by the editor as HTML.
          const html = event.clipboardData?.getData("text/html") ?? "";
          const formatted = html ? pastedFromHtml(html) : null;

          if (formatted && insertBlocks(view, formatted.content)) {
            const notices = [
              pasteNotice(formatted),
              formatted.removedInvisible && "Some characters that cannot be seen were removed.",
            ].filter((notice): notice is string => typeof notice === "string" && notice !== "");

            setClipboardNotice(notices.join(" "));

            return true;
          }

          const pasted = event.clipboardData?.getData("text/plain") ?? "";
          if (pasted) {
            const { text, removedInvisible } = cleanedForPaste(pasted);
            const notices = [
              event.clipboardData?.getData("text/html") &&
                "Pasted as plain text. Review its formatting before saving.",
              removedInvisible && "Some characters that cannot be seen were removed.",
            ].filter((notice): notice is string => typeof notice === "string" && notice !== "");
            if (notices.length > 0) setClipboardNotice(notices.join(" "));
            // Do not pass HTML or arbitrary editor-specific clipboard metadata
            // to extensions through the original ClipboardEvent.
            if (text) view.pasteText(text);
          } else {
            setClipboardNotice(
              "Nothing was inserted. Paste plain text; images and embedded content are not supported.",
            );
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
            setClipboardNotice(
              "Nothing was inserted. Paste plain text instead of dropping external content.",
            );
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

interface EditorFrameProps {
  label: string;
  readOnly: boolean;
  hideLabel?: boolean;
  /** Kept in view at the top, with the toolbar, such as a conflict's summary */
  summary?: ReactNode;
  editor: Editor | null;
  clipboardNotice: string;
}

/** The label, any notice about a paste, the toolbar and the editor. */
function EditorFrame({
  label,
  readOnly,
  hideLabel = false,
  editor,
  clipboardNotice,
  summary,
}: EditorFrameProps) {
  return (
    <Stack gap="xs">
      {!hideLabel && <BodyTextBold>{label}</BodyTextBold>}
      {/* With no toolbar to keep it in view, it sits above the document. */}
      {readOnly && summary}
      {clipboardNotice && (
        <Alert role="status" color="yellow">
          {clipboardNotice}
        </Alert>
      )}
      <RichTextEditor editor={editor}>
        {!readOnly && (
          // Sticky, so a long document can be formatted, and its tables
          // changed, far below the top without scrolling back up. It
          // sticks to the very top of the page's scrolling area, which is
          // below the ribbon, and goes with the editor once scrolled past.
          <RichTextEditor.Toolbar sticky stickyOffset={LAYOUT_STICKY_TOP}>
            {summary && <Box w="100%">{summary}</Box>}
            <RichTextEditor.ControlsGroup>
              <RichTextEditor.Bold />
              <RichTextEditor.Italic />
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
              <RichTextEditor.H2 />
              <RichTextEditor.H3 />
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
              <RichTextEditor.BulletList />
              <RichTextEditor.OrderedList />
              <RichTextEditor.Blockquote />
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
              <RichTextEditor.Link />
              <RichTextEditor.Unlink />
            </RichTextEditor.ControlsGroup>
            <TableControls editor={editor} />
          </RichTextEditor.Toolbar>
        )}
        <RichTextEditor.Content className={classes.content} />
      </RichTextEditor>
    </Stack>
  );
}
