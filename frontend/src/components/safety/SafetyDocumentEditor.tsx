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
 * shared computer.
 *
 * A conflict, a save refused because somebody saved a newer version first,
 * is handed to `onConflict` with what was sent. The page reopens the editor
 * on the newer version, with the person's changes carried over for them to
 * decide, part by part, and every later save checked against that newer
 * version (ADR 0004). Where Turva cannot do that, or with no `onConflict`,
 * the editor turns read-only, as revoked editing rights do, says why, and
 * offers the latest version in a new tab. The draft stays on screen and is
 * never copied or downloaded from here: a document that is not signed off
 * leaves Turva only through the safety file's own download.
 *
 * Text stays editable while a save is sent. A save that answers with
 * nothing typed since closes the editor, through `onSaved`. One that
 * answers after more was typed leaves it open, read-only, saying the
 * newest edits are not saved, since the draft now belongs to the version
 * before the save. Leaving, by any way, warns while anything is unsaved or
 * a save is under way, through `useDirtyFormNavigation`.
 *
 * The document page opens it in place of the document, under the title.
 */

import { Group, Stack } from "@mantine/core";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { ButtonPair } from "@/components/button";
import { FormStatus } from "@/components/form/Form";
import MarkdownEditor, {
  EditorIntegrityAlert,
  type DocumentDraft,
} from "@/components/markdown-editor";
import type { OpenedBlock, SaveEntry } from "@/components/markdown-editor/blocks";
import {
  undecidedText,
  type DocumentConflict,
} from "@/components/markdown-editor/conflictEditing";
import { ErrorMessage } from "@/components/typography";
import { isConflict } from "@/lib/safety";
import { useDirtyFormNavigation } from "@/components/warnings";

import NewerVersionNote from "./NewerVersionNote";
import {
  BEHIND,
  CONFLICT,
  FROZEN,
  NEWER_BESIDE_SAVE,
  outcomeOf,
  refusalOf,
  REOPENED,
  UNCERTAIN,
  type Outcome,
} from "./documentSaveOutcome";

export interface SafetyDocumentEditorProps {
  /** The document's title, shown above the editor, such as "Clinical safety case report" */
  title: string;
  /** The blocks the server sent, or null when it cannot open the document for editing */
  blocks: readonly OpenedBlock[] | null;
  /** Whether the safety file's own site shows underline and strikethrough */
  marks?: boolean;
  /** Whether the safety file's own site draws a callout as a box */
  callouts?: boolean;
  /** The version the blocks were read at: every save is checked against it */
  headSha: string;
  /** The document's own page, opened in a new tab after a conflict */
  latestHref: string;
  /**
   * Save the entries against the opened version. Resolves once Turva has
   * saved them; rejects with an `ApiError` saying why it did not.
   */
  onSave: (entries: SaveEntry[], expectedHead: string) => Promise<void>;
  /**
   * Close the editor on the version just saved. Called once a save
   * succeeds with nothing typed since it was sent, or when the person
   * throws away what was typed after one.
   */
  onSaved: () => void;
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
  /**
   * Set when the editor reopened on a newer version after a conflict: the
   * comparison of the opened version, what was sent, and the newer one
   */
  conflict?: DocumentConflict;
  /**
   * Reopen the editor on the newer version after a conflict, from the
   * entries that were sent and the version they were checked against.
   * Rejects, with an `Error` saying why, when Turva cannot.
   */
  onConflict?: (sent: SaveEntry[], openedHead: string) => Promise<void>;
  /**
   * News from the page about the version being edited, such as that it
   * changed since the page was loaded. Drawn under the save's own message,
   * so an error stays directly below the title.
   */
  notice?: ReactNode;
  /**
   * Somebody saved a newer version while this one is open. Said beside
   * Save, where it matters. The draft is never changed for it.
   */
  newerVersionSaved?: boolean;
}

export default function SafetyDocumentEditor({
  title,
  blocks,
  marks = false,
  callouts = true,
  headSha,
  latestHref,
  onSave,
  onSaved,
  onCancel,
  readOnly = false,
  timeoutMs = 30_000,
  autofocus = false,
  conflict,
  onConflict,
  notice,
  newerVersionSaved = false,
}: SafetyDocumentEditorProps) {
  const [draft, setDraft] = useState<DocumentDraft | null>(null);
  const [outcome, setOutcome] = useState<Outcome>({ kind: "none" });
  const [saving, setSaving] = useState(false);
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
  // Text stays editable while a save is sent: a save that answers after
  // more was typed never closes the editor over it.
  const locked = readOnly || frozen;
  const leaving = useDirtyFormNavigation({ unsaved: dirty, saving });
  const { noteEdit, startSave, afterSave } = leaving;

  const draftChanged = useCallback(
    (next: DocumentDraft) => {
      noteEdit();
      setDraft(next);
    },
    [noteEdit],
  );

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
    startSave();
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
      // Closes the editor only when nothing was typed since Save was
      // pressed. Otherwise the draft stays, read-only, and says so.
      if (mounted.current)
        setOutcome(afterSave(onSaved) ? { kind: "saved" } : { kind: "behind" });
    } catch (error) {
      clearTimeout(waiting);
      if (mounted.current && isConflict(error) && onConflict) {
        let limit: ReturnType<typeof setTimeout> | undefined;

        try {
          // The page reopens the editor on the newer version, as a new one.
          // A fetch that never answers must not hold Save and Cancel for
          // ever: past the wait, the read-only screen says so.
          await Promise.race([
            onConflict(entries, headSha),
            new Promise<never>((_, reject) => {
              limit = setTimeout(
                () => reject(new Error("Turva took too long to fetch the newer version.")),
                timeoutMs,
              );
            }),
          ]);
        } catch (reason) {
          if (mounted.current) {
            setOutcome({
              kind: "conflict",
              reason:
                reason instanceof Error ? reason.message : "Turva could not show what changed.",
            });
          }
        } finally {
          clearTimeout(limit);
        }
      } else if (mounted.current) {
        setOutcome(outcomeOf(error));
      }
    } finally {
      clearTimeout(waiting);
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [
    draft,
    readOnly,
    frozen,
    onSave,
    onSaved,
    onConflict,
    headSha,
    timeoutMs,
    startSave,
    afterSave,
  ]);

  const cancel = () => {
    if (saving) return;

    // After a save that left newer edits behind, leaving the editor shows
    // the version that was saved, not the one opened.
    if (outcome.kind === "behind") {
      leaving.confirmDiscard(
        onSaved,
        `What you typed after pressing Save will be thrown away. The ${title} was saved as it was when you pressed Save.`,
      );
      return;
    }

    leaving.confirmDiscard(
      onCancel,
      `Your changes to the ${title} will be thrown away. Nothing has been saved.`,
    );
  };

  return (
    <Stack gap="lg">
      {conflict && (outcome.kind === "none" || outcome.kind === "undecided") ? (
        <FormStatus variant="error" title={REOPENED.title} description={REOPENED.description} />
      ) : (
        <OutcomeStatus outcome={outcome} title={title} latestHref={latestHref} />
      )}
      {notice}
      <MarkdownEditor
        label={title}
        // The page's title already names the document.
        hideLabel
        blocks={blocks}
        marks={marks}
        callouts={callouts}
        readOnly={locked}
        onDraftChange={draftChanged}
        // After a conflict, the message above takes focus, so it is heard.
        autofocus={autofocus && !conflict}
        conflict={conflict}
      />
      {!readOnly && outcome.kind === "undecided" && (draft?.undecided ?? 0) > 0 && (
        // Beside Save, which it is about, and with the live count, so it
        // goes once the last decision is made.
        <Group justify="flex-end">
          <ErrorMessage>{undecidedText(draft?.undecided ?? 0)}</ErrorMessage>
        </Group>
      )}
      {!readOnly && (
        <NewerVersionNote
          message={newerVersionSaved && !frozen ? NEWER_BESIDE_SAVE : undefined}
        />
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
      {leaving.guard}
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
    case "behind":
      return (
        <FormStatus
          variant="partial_success"
          title={BEHIND.title}
          description={BEHIND.description(title)}
          action={{ label: "Open the saved version", href: latestHref }}
        />
      );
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
          description={outcome.reason ? `${outcome.reason} ${CONFLICT}` : CONFLICT}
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
