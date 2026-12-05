import { Box, Group, Stack } from "@mantine/core";
import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router";

import { ApiError } from "../api/client";
import type { SafetyDocumentDetail } from "../api/types";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import DocumentNodes from "../components/safety/DocumentNodes";
import { hasVersion, savedAt, versionText } from "../components/safety/documentSaves";
import { BodyText, BodyTextBold, PageHeader } from "../components/typography";
import { documentPath, getDocument, isNotFound } from "../lib/safety";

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

  return (
    <Box maw={960}>
      <Stack gap="lg">
        <PageHeader title={doc.title} />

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
