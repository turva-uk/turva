/**
 * One controlled safety document, edited and saved: the overview, the risk
 * management plan or the safety case report, never the generated hazard
 * log.
 *
 * It wraps the document editor in `MarkdownEditor`, and saves what
 * `buildSave()` gives: every part left alone is sent as kept, by its id and
 * hash, so the server copies its stored bytes rather than any rewritten
 * text. The save is checked against the version that was opened, which is
 * passed to `onSave` with the entries, never a fresher one (ADR 0004).
 *
 * The draft is kept on every failure, in this component's state and
 * nowhere else: never in local or session storage, so nothing is left on a
 * shared computer. A conflict never puts the newer text into the editor.
 * It turns the editor read-only, as revoked editing rights do, and offers
 * the latest version in a new tab. The draft stays on screen and is never
 * copied or downloaded from here: a document that is not signed off leaves
 * Turva only through the safety file's own download.
 *
 * The document page opens it in place of the document, under the title.
 */

import { Group, Stack } from "@mantine/core";
import { type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { UNSAFE_DataRouterContext, useBlocker, useInRouterContext } from "react-router";

import { ButtonPair } from "@/components/button";
import { ConfirmModal } from "@/components/confirm-modal";
import { FormStatus } from "@/components/form/Form";
import MarkdownEditor, {
  EditorIntegrityAlert,
  type DocumentDraft,
} from "@/components/markdown-editor";
import type { OpenedBlock, SaveEntry } from "@/components/markdown-editor/blocks";
import { undecidedText } from "@/components/markdown-editor/conflictEditing";
import { ErrorMessage } from "@/components/typography";
import DirtyFormNavigation from "@/components/warnings";

import {
  CONFLICT,
  FROZEN,
  outcomeOf,
  refusalOf,
  UNCERTAIN,
  type Outcome,
} from "./documentSaveOutcome";

export interface SafetyDocumentEditorProps {
  /** The document's title, shown above the editor, such as "Clinical safety case report" */
  title: string;
  /** The blocks the server sent, or null when it cannot open the document for editing */
  blocks: readonly OpenedBlock[] | null;
  /** The version the blocks were read at: every save is checked against it */
  headSha: string;
  /** The document's own page, opened in a new tab after a conflict */
  latestHref: string;
  /**
   * Save the entries against the opened version. Resolves once Turva has
   * saved them; rejects with an `ApiError` saying why it did not.
   */
  onSave: (entries: SaveEntry[], expectedHead: string) => Promise<void>;
  /** Leave the editor, once any changes have been discarded */
  onCancel: () => void;
  /** Read-only, as for somebody who may read the file but not write it */
  readOnly?: boolean;
  /**
   * How long to wait for an answer before saying the save may not have
   * happened. Save stays held until the answer comes, so it cannot be sent
   * twice.
   */
  timeoutMs?: number;
  /** Take focus as it opens, as when an Edit button that has gone opened it */
  autofocus?: boolean;
}

export default function SafetyDocumentEditor({
  title,
  blocks,
  headSha,
  latestHref,
  onSave,
  onCancel,
  readOnly = false,
  timeoutMs = 30_000,
  autofocus = false,
}: SafetyDocumentEditorProps) {
  const [draft, setDraft] = useState<DocumentDraft | null>(null);
  const [outcome, setOutcome] = useState<Outcome>({ kind: "none" });
  const [saving, setSaving] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  // Set before the save is sent, so a second press cannot send it twice.
  const busy = useRef(false);
  const mounted = useRef(false);
  // The entries last sent: after a conflict, what the person's changes were.
  const sent = useRef<SaveEntry[] | null>(null);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const frozen = FROZEN.has(outcome.kind) || outcome.kind === "saved";
  const dirty = (draft?.changed ?? false) && outcome.kind !== "saved";
  // Nothing is typed while a save is sent: a success would leave edit
  // mode, and take anything typed meanwhile with it.
  const locked = readOnly || frozen || saving;

  const save = useCallback(async () => {
    if (busy.current || !draft || readOnly || frozen) return;

    let entries: SaveEntry[];

    try {
      entries = draft.prepareSave();
    } catch (error) {
      // An unticked part is shown beside its box by the editor; anything
      // else stops the save loudly.
      setOutcome(refusalOf(error));
      return;
    }

    busy.current = true;
    sent.current = entries;
    setSaving(true);
    setOutcome({ kind: "none" });

    // The wait only says the outcome is unknown. It never cancels the
    // request, which Turva may still be writing, and the answer, when it
    // comes, replaces it.
    const waiting = setTimeout(() => {
      if (mounted.current) setOutcome({ kind: "uncertain", detail: UNCERTAIN });
    }, timeoutMs);

    try {
      await onSave(entries, headSha);
      if (mounted.current) setOutcome({ kind: "saved" });
    } catch (error) {
      if (mounted.current) setOutcome(outcomeOf(error));
    } finally {
      clearTimeout(waiting);
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [draft, readOnly, frozen, onSave, headSha, timeoutMs]);

  const cancel = useCallback(() => {
    if (saving) return;
    if (dirty) setConfirmingCancel(true);
    else onCancel();
  }, [saving, dirty, onCancel]);

  return (
    <Stack gap="lg">
      <OutcomeStatus outcome={outcome} title={title} latestHref={latestHref} />
      <MarkdownEditor
        label={title}
        // The page's title already names the document.
        hideLabel
        blocks={blocks}
        readOnly={locked}
        onDraftChange={setDraft}
        autofocus={autofocus}
      />
      {!readOnly && outcome.kind === "undecided" && (draft?.undecided ?? 0) > 0 && (
        // Beside Save, which it is about, and with the live count, so it
        // goes once the last decision is made.
        <Group justify="flex-end">
          <ErrorMessage>{undecidedText(draft?.undecided ?? 0)}</ErrorMessage>
        </Group>
      )}
      {!readOnly && (
        <ButtonPair
          acceptLabel="Save"
          onAccept={() => void save()}
          acceptDisabled={!dirty || frozen || saving}
          acceptLoading={saving}
          onCancel={cancel}
          cancelDisabled={saving}
        />
      )}
      <ConfirmModal
        opened={confirmingCancel}
        onClose={() => setConfirmingCancel(false)}
        onAccept={() => {
          setConfirmingCancel(false);
          onCancel();
        }}
        title="Discard your changes?"
        acceptLabel="Discard changes"
        cancelLabel="Keep editing"
      >
        {`Your changes to the ${title} will be thrown away. Nothing has been saved.`}
      </ConfirmModal>
      <LeaveWarning when={dirty || saving} />
    </Stack>
  );
}

/** The message for the last save, directly above the editor. */
function OutcomeStatus({
  outcome,
  title,
  latestHref,
}: {
  outcome: Outcome;
  title: string;
  latestHref: string;
}): ReactNode {
  const latest = { label: "Open the latest version", href: latestHref };

  switch (outcome.kind) {
    case "none":
      return null;
    case "saved":
      return (
        <FormStatus
          variant="success"
          title="Saved"
          description={`Turva saved a new version of the ${title}.`}
        />
      );
    case "conflict":
      return (
        <FormStatus
          variant="error"
          title="Nothing was saved: this document changed"
          description={CONFLICT}
          action={latest}
        />
      );
    case "revoked":
      return (
        <FormStatus
          variant="error"
          title="You can no longer edit this document"
          description={`${outcome.detail} Nothing was saved. Your changes stay on screen until you leave this page.`}
        />
      );
    case "refused":
      return <EditorIntegrityAlert failure={outcome.failure} />;
    case "undecided":
      // Said beside Save, which it is about; the editor has moved to the part.
      return null;
    case "uncertain":
      return (
        <FormStatus
          variant="timeout"
          title="The save may not have happened"
          description={outcome.detail}
          action={latest}
        />
      );
    case "rejected":
      return (
        <FormStatus
          variant="error"
          title="Nothing was saved"
          description={outcome.detail}
          retainsDraft
        />
      );
  }
}

/**
 * Warn before the page is left with changes unsaved, or a save under way:
 * the browser's own warning when the tab closes or reloads, and Turva's
 * when somebody follows a link inside it.
 */
function LeaveWarning({ when }: { when: boolean }) {
  const inRouter = useInRouterContext();
  const dataRouter = useContext(UNSAFE_DataRouterContext);

  useEffect(() => {
    if (!when) return;

    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warn);

    return () => window.removeEventListener("beforeunload", warn);
  }, [when]);

  // Blocking a link needs a data router; a story or test without one
  // still has the browser's warning.
  return inRouter && dataRouter ? <LinkBlocker when={when} /> : null;
}

function LinkBlocker({ when }: { when: boolean }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      when &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );

  return <DirtyFormNavigation blocker={blocker} />;
}
