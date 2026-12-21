import { Box, Group, Stack } from "@mantine/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "react-router";

import { ApiError } from "../api/client";
import { classifyBlocks, type SaveEntry } from "../components/markdown-editor/blocks";
import { compareVersions } from "../components/markdown-editor/conflict";
import {
  conflictOpening,
  type DocumentConflict,
} from "../components/markdown-editor/conflictEditing";
import type { Commit, SafetyDocumentDetail, SavedChange } from "../api/types";
import { IconTextButton } from "../components/button";
import { FormStatus } from "../components/form/Form";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import DocumentNodes from "../components/safety/DocumentNodes";
import SafetyDocumentEditor from "../components/safety/SafetyDocumentEditor";
import { hasVersion, savedAt, versionText } from "../components/safety/documentSaves";
import { useReplaceableMessage } from "../components/page-message";
import NewerSaveNotice from "../components/safety/NewerSaveNotice";
import { BodyText, BodyTextBold, BodyTextInline, PageHeader } from "../components/typography";
import {
  documentPath,
  getDocument,
  isNotFound,
  saveDocument,
  useNewerVersionCheck,
} from "../lib/safety";

/** The document Turva writes from the hazards themselves: never edited here. */
const GENERATED = new Set(["hazard-log"]);

/**
 * The parts somebody may edit: only for an editor, read at the version
 * shown, and never the generated hazard log. Null otherwise.
 */
function editableBlocks(data: SafetyDocumentDetail): SafetyDocumentDetail["blocks"] | null {
  const { document: doc } = data;
  const sourceAvailable =
    /^[a-f0-9]{40}$/.test(doc.source_commit) && doc.source_commit === data.head_sha;

  return data.can_edit && sourceAvailable && !GENERATED.has(doc.key) ? data.blocks : null;
}

/**
 * Whether `latest` holds a save to this document after the one `opened`
 * was read at. The file's own version moves for any save in the file, such
 * as a hazard's, so the document's last change is compared instead.
 */
function documentChanged(opened: SafetyDocumentDetail, latest: SafetyDocumentDetail): boolean {
  return saveKey(opened.last_changed) !== saveKey(latest.last_changed);
}

/** One save told apart from another, by its commit and when it was made. */
function saveKey(commit: Commit | null): string {
  return commit ? `${commit.short_sha} ${commit.committed_at}` : "";
}

/**
 * The newest save to this document in `latest`, read with the version the
 * page opened as `since`, so the server says whether the person made it.
 * Without that answer, the document's last change, not marked as theirs.
 */
function newestSave(latest: SafetyDocumentDetail): SavedChange | null {
  const commits = latest.changed_since?.commits ?? [];
  const named = commits[commits.length - 1];

  if (named) return named;

  return latest.last_changed ? { ...latest.last_changed, by_you: false } : null;
}

/**
 * The newest save to a document that changed since `opened`, asked for
 * again with `since` so the server says whether the person made it. If that
 * ask fails, the document's last change, not marked as theirs: it only
 * names who saved, and the editor still opens.
 */
async function newestSaveSince(
  slug: string,
  key: string,
  opened: string,
  latest: SafetyDocumentDetail,
): Promise<SavedChange | null> {
  try {
    return newestSave(await getDocument(slug, key, undefined, opened));
  } catch {
    return newestSave(latest);
  }
}

const NOT_FOUND =
  "That document does not exist in this safety file, or you do not have access to it.";

export function SafetyDocumentPage() {
  const { slug = "", documentKey = "" } = useParams<{ slug: string; documentKey: string }>();

  // Refuse a bad identifier before any request, rather than letting a
  // dot segment or separator reach the URL.
  let path: string;
  try {
    path = documentPath(slug, documentKey);
  } catch {
    return (
      <Failure description="The safety file or document identifier is invalid. Return to the safety files list." />
    );
  }

  // Keyed on the path, so moving to another document starts afresh: the
  // last document never shows under the next one's heading (TH-001).
  return <DocumentContent key={path} slug={slug} documentKey={documentKey} />;
}

function Failure({ description }: { description: string }) {
  return (
    <Stack gap="lg">
      <PageHeader title="Document" />
      <Box role="alert">
        <StateMessage
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load that document"
          description={description}
        />
      </Box>
    </Stack>
  );
}

function DocumentContent({ slug, documentKey }: { slug: string; documentKey: string }) {
  const { hash } = useLocation();
  const [data, setData] = useState<SafetyDocumentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // After a conflict: the comparison the editor reopened with, on the newer version.
  const [conflict, setConflict] = useState<DocumentConflict | null>(null);
  // What the last save did, made a new version or found nothing to save, or
  // why the editor did not open, under the page's title. The next save or
  // opening replaces it.
  const showOutcome = useReplaceableMessage();
  const editButton = useRef<HTMLButtonElement>(null);
  // Edit fetches the latest version before the editor opens: held while it
  // does, so a second press cannot open it twice.
  const [opening, setOpening] = useState(false);
  const openingNow = useRef(false);
  const openFailed = (why: string) =>
    showOutcome({ variant: "error", title: "The editor did not open", description: why });
  // The save to this document found as Edit was pressed, newer than the
  // page had shown: the editor opened on it, and says so.
  const [changedOnOpen, setChangedOnOpen] = useState<SavedChange | null>(null);
  // A save to this document made while the editor is open. Said, and never
  // put into the draft: the person decides each difference when they save.
  const [newer, setNewer] = useState<SavedChange | null>(null);
  // The save whose notice the person dismissed: a later check finding the
  // same save stays quiet, and a save after it speaks again. The line
  // beside Save stays either way.
  const [dismissedNewer, setDismissedNewer] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);
  // Set as the editor closes, so focus goes back to Edit, where it was.
  const returning = useRef(false);
  // The last save's answer, kept until the editor says to show it: at
  // once, or only when the person throws away what they typed after it.
  const lastSave = useRef<{ next: SafetyDocumentDetail; expectedHead: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    getDocument(slug, documentKey, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setData(loaded);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (isNotFound(reason)) setError(NOT_FOUND);
        else
          setError(
            reason instanceof ApiError
              ? reason.message
              : "Something went wrong. Please try again.",
          );
      });

    return () => controller.abort();
  }, [slug, documentKey]);

  // While the editor is open, ask now and then, and whenever the person
  // comes back to the tab, whether somebody saved a newer version of this
  // document. A new version held, as after a conflict reopens the editor
  // on a newer one, starts the check again.
  const askNewer = useCallback(
    async (signal: AbortSignal): Promise<SavedChange | null> => {
      if (!data) return null;

      const latest = await getDocument(slug, documentKey, signal, data.head_sha);

      return documentChanged(data, latest) ? newestSave(latest) : null;
    },
    [data, slug, documentKey],
  );

  useNewerVersionCheck({ enabled: editing && data !== null, ask: askNewer, onNewer: setNewer });

  // A link to a section in another document arrives before that document
  // has loaded, so the browser cannot scroll to it by itself.
  useEffect(() => {
    if (!data || !hash) return;

    let id = hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // A malformed fragment must not unmount the evidence page. Keep it
      // literally rather than guessing a repaired heading address.
    }
    document.getElementById(id)?.scrollIntoView();
  }, [data, hash]);

  // Back to Edit as the editor closes: the control focus was in has gone.
  useEffect(() => {
    if (editing || !returning.current) return;

    returning.current = false;
    editButton.current?.focus();
  }, [editing]);

  // The side bar shows where the document sits: its file, the file's
  // documents, then the document itself, marked as the page open. The
  // addresses have no trailing slash, which the side bar needs to match
  // the page whether or not its own address ends in one.
  const filePath = data ? `/safety-files/${data.safety_file.slug}` : "";
  const documentsPath = `${filePath}/documents`;
  usePageSublink(
    data
      ? [
          { parent: "/safety-files", to: filePath, label: data.safety_file.name },
          { parent: filePath, to: documentsPath, label: "Documents" },
          {
            parent: documentsPath,
            to: `${documentsPath}/${data.document.key}`,
            label: data.document.title,
          },
        ]
      : null,
  );

  if (error) return <Failure description={error} />;
  if (!data) return <PageSpinner label="Loading the document" />;

  const { document: doc, safety_file: file, first_saved: first, last_changed: last } = data;
  const sourceAvailable =
    /^[a-f0-9]{40}$/.test(doc.source_commit) && doc.source_commit === data.head_sha;
  const blocks = editableBlocks(data);
  const here = `/safety-files/${file.slug}/documents/${doc.key}`;

  // Answers with the document read afresh, kept until `closeSaved` shows
  // it. A failure throws, and the editor keeps the draft: the page never
  // fetches the document again into it.
  const save = async (entries: SaveEntry[], expectedHead: string) => {
    lastSave.current = {
      next: await saveDocument(file.slug, doc.key, entries, expectedHead),
      expectedHead,
    };
  };

  // Shows what Git now holds, and closes the editor. The editor calls it
  // only when nothing typed after Save would be lost by it.
  const closeSaved = () => {
    const done = lastSave.current;

    if (!done) return;

    lastSave.current = null;
    setData(done.next);
    setConflict(null);
    setChangedOnOpen(null);
    setNewer(null);
    returning.current = true;
    setEditing(false);
    // Turva commits nothing when the document is as it was, and answers
    // with the version that was opened.
    const saved = done.next.document;
    showOutcome(
      done.next.head_sha === done.expectedHead
        ? {
            variant: "success",
            title: "Nothing needed saving",
            description: `The ${saved.title} is as it was, so Turva made no new version.`,
          }
        : {
            variant: "success",
            title: "Saved",
            description: `Turva saved ${hasVersion(saved.version) ? `version ${versionText(saved.version)} of ` : ""}the ${saved.title}. It is shown below as the PDF will show it.`,
          },
    );
  };

  // A save refused because somebody saved first: open the newer version,
  // compare it with what was opened and what was sent, and reopen the
  // editor on it with the person's changes carried over. Any step that
  // fails throws, saying why, and the editor falls back to the read-only
  // conflict screen with the draft on it. Nothing is saved here.
  const reopen = async (sent: SaveEntry[], openedHead: string) => {
    if (!blocks) throw new Error("Turva cannot reopen this document for editing.");

    let newer: SafetyDocumentDetail;

    try {
      newer = await getDocument(file.slug, doc.key, undefined, openedHead);
    } catch (reason) {
      throw new Error(
        `Turva could not fetch the newer version${reason instanceof ApiError ? `: ${reason.message}` : "."}`,
        { cause: reason },
      );
    }

    // A 409 means the file moved on: the same version back cannot be compared
    // with, and would not reopen the editor, which is keyed on the version.
    if (newer.head_sha === openedHead) {
      throw new Error("Turva found no newer version than the one you opened.");
    }

    const newerBlocks = editableBlocks(newer);

    if (!newerBlocks) throw new Error("Turva cannot open the newer version for editing.");
    if (!newer.changed_since) {
      throw new Error("Turva could not say what changed since you opened the document.");
    }

    let next: DocumentConflict;

    try {
      next = {
        stretches: compareVersions(blocks, sent, newerBlocks, newer.changed_since.blocks),
        changes: newer.changed_since,
      };
      // Opened here first, so a comparison the editor cannot show falls
      // back with the draft still on screen, rather than in place of it.
      conflictOpening(
        classifyBlocks(
          newerBlocks,
          newer.document.marks ?? false,
          newer.document.callouts ?? true,
        ),
        next,
      );
    } catch (reason) {
      throw new Error(
        `Turva could not compare your changes with the newer version${reason instanceof Error ? `: ${reason.message}` : "."}`,
        { cause: reason },
      );
    }

    setData(newer);
    setConflict(next);
    setChangedOnOpen(null);
    setNewer(null);
  };

  // Edit opens the latest version, never the copy the page loaded: somebody
  // may have saved since, in another tab or another office. If they did,
  // the page shows it and the editor says so. Nothing is typed yet, so
  // there is no draft to keep. A fetch that fails opens nothing.
  const openEditor = async () => {
    if (openingNow.current) return;

    openingNow.current = true;
    setOpening(true);
    showOutcome(null);

    try {
      const latest = await getDocument(file.slug, doc.key);

      if (!mounted.current) return;

      const changedBy = documentChanged(data, latest)
        ? await newestSaveSince(file.slug, doc.key, data.head_sha, latest)
        : null;

      if (!mounted.current) return;

      setData(latest);
      if (!editableBlocks(latest)) {
        openFailed(
          latest.can_edit
            ? (latest.editing_unavailable ??
                "Turva cannot open the latest version for editing.")
            : "You can no longer edit this document.",
        );
        return;
      }

      setChangedOnOpen(changedBy);
      setNewer(null);
      setEditing(true);
    } catch (reason) {
      if (!mounted.current) return;
      openFailed(
        `Turva could not check for a newer version, so the editor did not open${reason instanceof ApiError ? `: ${reason.message}` : "."} Try again.`,
      );
    } finally {
      openingNow.current = false;
      if (mounted.current) setOpening(false);
    }
  };

  const notice =
    newer && saveKey(newer) !== dismissedNewer ? (
      <NewerSaveNotice
        save={newer}
        what={`the ${doc.title}`}
        onSave="document"
        latestHref={here}
        onDismiss={() => setDismissedNewer(saveKey(newer))}
      />
    ) : changedOnOpen ? (
      <FormStatus
        variant="partial_success"
        title="This document changed since you opened this page"
        description={
          <>
            You are editing the latest version, saved by{" "}
            {changedOnOpen.by_you ? "you" : changedOnOpen.author_name || "somebody"} on{" "}
            {savedAt(changedOnOpen)}.
          </>
        }
        onDismiss={() => setChangedOnOpen(null)}
      />
    ) : null;

  if (editing && blocks) {
    return (
      <Box>
        <Stack gap="lg">
          <PageHeader title={doc.title} />
          <SafetyDocumentEditor
            // A new version is a new draft: never the old one over new text.
            key={`${doc.key}:${data.head_sha}`}
            title={doc.title}
            blocks={blocks}
            marks={doc.marks ?? false}
            callouts={doc.callouts ?? true}
            headSha={data.head_sha}
            latestHref={here}
            onSave={save}
            onSaved={closeSaved}
            conflict={conflict ?? undefined}
            onConflict={reopen}
            notice={notice}
            newerVersionSaved={newer !== null}
            onCancel={() => {
              setConflict(null);
              setChangedOnOpen(null);
              setNewer(null);
              returning.current = true;
              setEditing(false);
            }}
            autofocus
          />
        </Stack>
      </Box>
    );
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader
          title={doc.title}
          action={
            blocks ? (
              <IconTextButton
                ref={editButton}
                icon="pencil"
                label="Edit document"
                loading={opening}
                onClick={() => void openEditor()}
              />
            ) : undefined
          }
        />

        {!sourceAvailable && (
          <Box role="alert">
            <StateMessage
              icon={<IconAlertCircle />}
              colour="alert"
              title="Source version unavailable"
              description="A matching full source reference was not supplied. This view cannot establish which saved safety-file version the document belongs to."
            />
          </Box>
        )}

        {/* Laid out as the hazard and mitigation pages' own lists are. */}
        <Stack gap="xs">
          <Group gap="sm">
            <BodyTextBold>Updated by:</BodyTextBold>
            <BodyText>{last?.author_name || "Not recorded"}</BodyText>
          </Group>
          <Group gap="sm">
            <BodyTextBold>Version:</BodyTextBold>
            {/* A number alone could be read as an approved version (TH-001). */}
            <BodyText>
              {versionText(doc.version)}
              {hasVersion(doc.version) && " (saved changes, not approval)"}
            </BodyText>
          </Group>
          <Group gap="sm">
            <BodyTextBold>Created:</BodyTextBold>
            <BodyText>{savedAt(first)}</BodyText>
          </Group>
          <Group gap="sm">
            <BodyTextBold>Updated:</BodyTextBold>
            <BodyText>{savedAt(last)}</BodyText>
          </Group>
        </Stack>

        {data.can_edit && data.editing_unavailable && (
          <BodyText>{data.editing_unavailable}</BodyText>
        )}

        <Box component="details">
          <Box component="summary" fw={700}>
            Source details
          </Box>
          <Stack gap="xs" mt="sm">
            {sourceAvailable && (
              <BodyText preserveLines>
                <BodyTextInline bold>Saved safety-file reference:</BodyTextInline>{" "}
                {doc.source_commit}
              </BodyText>
            )}
            <BodyText preserveLines>
              <BodyTextInline bold>Source file:</BodyTextInline> {doc.path}
            </BodyText>
            {last && (
              <BodyText preserveLines>
                <BodyTextInline bold>Last change:</BodyTextInline> {last.subject}
              </BodyText>
            )}
          </Stack>
        </Box>

        <DocumentNodes document={doc} slug={file.slug} />
      </Stack>
    </Box>
  );
}
