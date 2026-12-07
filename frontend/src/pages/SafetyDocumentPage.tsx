import { Box, Group, Stack } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import { useLocation, useParams } from "react-router";

import { ApiError } from "../api/client";
import { classifyBlocks, type SaveEntry } from "../components/markdown-editor/blocks";
import { compareVersions } from "../components/markdown-editor/conflict";
import {
  conflictOpening,
  type DocumentConflict,
} from "../components/markdown-editor/conflictEditing";
import type { SafetyDocumentDetail } from "../api/types";
import { IconTextButton } from "../components/button";
import { FormStatus } from "../components/form/Form";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import DocumentNodes from "../components/safety/DocumentNodes";
import SafetyDocumentEditor from "../components/safety/SafetyDocumentEditor";
import { hasVersion, savedAt, versionText } from "../components/safety/documentSaves";
import { BodyText, BodyTextBold, PageHeader } from "../components/typography";
import { documentPath, getDocument, isNotFound, saveDocument } from "../lib/safety";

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
    <Stack maw={960} gap="lg">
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
  // What the last save did: made a new version, or found nothing to save.
  const [saved, setSaved] = useState<"saved" | "unchanged" | null>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  // Set as the editor closes, so focus goes back to Edit, where it was.
  const returning = useRef(false);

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

  // Answers with the document read afresh, so the page shows what Git now
  // holds. A failure throws, and the editor keeps the draft: the page
  // never fetches the document again into it.
  const save = async (entries: SaveEntry[], expectedHead: string) => {
    const next = await saveDocument(file.slug, doc.key, entries, expectedHead);

    setData(next);
    setConflict(null);
    returning.current = true;
    setEditing(false);
    // Turva commits nothing when the document is as it was, and answers
    // with the version that was opened.
    setSaved(next.head_sha === expectedHead ? "unchanged" : "saved");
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
      conflictOpening(classifyBlocks(newerBlocks), next);
    } catch (reason) {
      throw new Error(
        `Turva could not compare your changes with the newer version${reason instanceof Error ? `: ${reason.message}` : "."}`,
        { cause: reason },
      );
    }

    setData(newer);
    setConflict(next);
  };

  if (editing && blocks) {
    return (
      <Box maw={960}>
        <Stack gap="lg">
          <PageHeader title={doc.title} />
          <SafetyDocumentEditor
            // A new version is a new draft: never the old one over new text.
            key={`${doc.key}:${data.head_sha}`}
            title={doc.title}
            blocks={blocks}
            headSha={data.head_sha}
            latestHref={here}
            onSave={save}
            conflict={conflict ?? undefined}
            onConflict={reopen}
            onCancel={() => {
              setConflict(null);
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
    <Box maw={960}>
      <Stack gap="lg">
        <PageHeader
          title={doc.title}
          action={
            blocks ? (
              <IconTextButton
                ref={editButton}
                icon="pencil"
                label="Edit document"
                onClick={() => {
                  setSaved(null);
                  setEditing(true);
                }}
              />
            ) : undefined
          }
        />

        {saved === "saved" && (
          <FormStatus
            variant="success"
            title="Saved"
            description={`Turva saved ${hasVersion(doc.version) ? `version ${versionText(doc.version)} of ` : ""}the ${doc.title}. It is shown below as the published site will show it.`}
            onDismiss={() => setSaved(null)}
          />
        )}
        {saved === "unchanged" && (
          <FormStatus
            variant="success"
            title="Nothing needed saving"
            description={`The ${doc.title} is as it was, so Turva made no new version.`}
            onDismiss={() => setSaved(null)}
          />
        )}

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
                Saved safety-file reference: {doc.source_commit}
              </BodyText>
            )}
            <BodyText preserveLines>
              Source file: <code>{doc.path}</code>
            </BodyText>
            {last && <BodyText preserveLines>Last change: {last.subject}</BodyText>}
            <BodyText>
              Read-only committed evidence. This view is not a PDF export or clinical approval.
              The saved safety-file reference identifies the snapshot cited by a PDF; the
              document version counts only this document's saved changes.
            </BodyText>
          </Stack>
        </Box>

        <DocumentNodes document={doc} slug={file.slug} />
      </Stack>
    </Box>
  );
}
