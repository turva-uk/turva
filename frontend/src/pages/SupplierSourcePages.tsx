/**
 * A safety file's supplier documents: the list, the upload form, and one
 * document's own page.
 *
 * Each names its trail in the side bar beneath the file, as Supplier
 * documents, then the document. The upload sends the version the list was
 * opened at, so an upload against a file that has moved on is refused
 * rather than added to a version nobody has seen.
 */

import { Box, Group, Stack } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import type {
  ExtractionSummary,
  SupplierSource,
  SupplierSourceDetail,
  SupplierSourceList,
} from "../api/types";
import ActionCard from "../components/action-card";
import { ExtraButton, IconTextButton } from "../components/button";
import ConfirmModal from "../components/confirm-modal/ConfirmModal";
import { FormStatus, useProblemsStatus } from "../components/form/Form";
import { type PageMessageInput, useReplaceableMessage } from "../components/page-message";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconTablePlus,
  IconUpload,
} from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import AuditTrailTable from "../components/safety/AuditTrailTable";
import SupplierSourceDetailView from "../components/safety/SupplierSourceDetail";
import { readerText } from "../components/safety/extractionText";
import { fileKind } from "../components/safety/supplierSource";
import SupplierSourceForm from "../components/safety/SupplierSourceForm";
import { DataTable } from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { BodyText, Heading, PageHeader, TextLink } from "../components/typography";
import { NEWER_EDITS_NOT_SAVED, useDirtyFormNavigation } from "../components/warnings";
import {
  addSource,
  downloadSource,
  getSource,
  isNotFound,
  listSources,
  type SupplierSourceInput,
} from "../lib/safety";

const TITLE = "Supplier documents";
const NOT_FOUND =
  "That safety file or document does not exist, or you do not have access to it.";

const STATUS_TEXT: Record<SupplierSource["status"], string> = {
  active: "In use",
  superseded: "Superseded",
  withdrawn: "Withdrawn",
};

const columns: Column<SupplierSource>[] = [
  {
    header: "ID",
    render: (source) => source.id,
    accessor: (source) => source.id,
    width: "7.5rem",
  },
  { header: "Document", render: (source) => source.title, accessor: (source) => source.title },
  {
    header: "Supplier",
    render: (source) => source.supplier,
    accessor: (source) => source.supplier,
  },
  {
    header: "Version",
    render: (source) => source.supplier_version || "Not stated",
    width: "8rem",
  },
  {
    header: "Status",
    render: (source) => STATUS_TEXT[source.status],
    accessor: (source) => source.status,
    width: "9rem",
  },
  {
    header: "Original",
    render: (source) =>
      source.original_available === false
        ? "Not available"
        : fileKind(source.original.media_type),
    width: "10rem",
  },
];

const readingColumns: Column<ExtractionSummary>[] = [
  { header: "Extraction", render: (reading) => reading.id, width: "7.5rem" },
  { header: "Extracted by", render: (reading) => readerText(reading.extractor) },
  { header: "Rows", render: (reading) => String(reading.counts.rows_seen), width: "6rem" },
  {
    header: "Extracted",
    render: (reading) => String(reading.counts.candidates),
    width: "6rem",
  },
  {
    header: "Could not be read",
    render: (reading) => String(reading.counts.unreadable),
    width: "10rem",
  },
];

function message(reason: unknown): string {
  if (isNotFound(reason)) return NOT_FOUND;
  return reason instanceof ApiError ? reason.message : "Something went wrong.";
}

/** Loads a file's supplier documents, or says why it could not. */
function useSources(slug: string) {
  const [data, setData] = useState<SupplierSourceList | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    listSources(slug, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setData(loaded);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(message(reason));
      });

    return () => controller.abort();
  }, [slug]);

  return { data, error };
}

function LoadFailure({ title, error }: { title: string; error: string }) {
  return (
    <Stack>
      <PageHeader title={title} />
      <Box role="alert">
        <StateMessage
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load the supplier documents"
          description={error}
        />
      </Box>
    </Stack>
  );
}

/* ------------------------------------------------------------------ */
/*  The list                                                           */
/* ------------------------------------------------------------------ */

export function SupplierSourcesPage() {
  const { slug = "" } = useParams();
  return <OpenedSources key={slug} slug={slug} />;
}

function OpenedSources({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const { data, error } = useSources(slug);
  const filePath = `/safety-files/${slug}`;

  usePageSublink(
    data
      ? [
          { parent: "/safety-files", to: filePath, label: data.safety_file.name },
          { parent: filePath, to: `${filePath}/sources`, label: TITLE },
        ]
      : null,
  );

  if (error) return <LoadFailure title={TITLE} error={error} />;
  if (!data) return <PageSpinner label="Loading the supplier documents" />;

  // An empty list has nothing to open, so the team goes straight to the
  // upload. Someone outside the team still sees the empty list.
  if (data.can_upload && data.sources.length === 0) {
    return <Navigate to={`${filePath}/sources/new`} replace />;
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={TITLE} />
        <BodyText>
          The suppliers' DCB0129 safety cases this file relies on. Each is numbered SRC-001
          onwards, SRC for source.
        </BodyText>
        <DataTable
          data={data.sources}
          columns={columns}
          getRowKey={(source) => source.id}
          onRowClick={(source) => void navigate(`${filePath}/sources/${source.id}`)}
          emptyMessage="No supplier documents yet."
          controls={
            data.can_upload ? (
              <ExtraButton
                aria-label="Upload a supplier document"
                icon={<IconUpload />}
                onClick={() => void navigate(`${filePath}/sources/new`)}
              />
            ) : undefined
          }
        />
      </Stack>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/*  The upload                                                         */
/* ------------------------------------------------------------------ */

export function SupplierSourceUploadPage() {
  const { slug = "" } = useParams();
  return <OpenedUpload key={slug} slug={slug} />;
}

const UPLOAD_TITLE = "Upload a supplier document";

function OpenedUpload({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const { data, error } = useSources(slug);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [clashWith, setClashWith] = useState<string[]>([]);
  const [unsaved, setUnsaved] = useState(false);
  // The uploaded document, when the upload answered after more was changed:
  // the page stays, and the newer details are never uploaded from here.
  const [uploadedBehind, setUploadedBehind] = useState<string | null>(null);
  // One upload at a time, however quickly the form is sent: set before the
  // first await, where the saving state is not yet drawn.
  const pending = useRef(false);
  const leaving = useDirtyFormNavigation({ unsaved, saving });
  // How many fields a press of Upload found needing attention.
  const problems = useProblemsStatus();
  const filePath = `/safety-files/${slug}`;

  usePageSublink(
    data
      ? [
          { parent: "/safety-files", to: filePath, label: data.safety_file.name },
          { parent: filePath, to: `${filePath}/sources`, label: TITLE },
        ]
      : null,
  );

  if (error) return <LoadFailure title={UPLOAD_TITLE} error={error} />;
  if (!data) return <PageSpinner label="Loading the safety file" />;

  // The file's name leads, as the hazard and mitigation pages name theirs.
  const title = `${data.safety_file.name}: ${UPLOAD_TITLE}`;

  if (!data.can_edit) {
    // As the hazard and mitigation forms do: no form someone cannot send.
    return (
      <Stack>
        <PageHeader title={title} />
        <StateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Read-only safety file"
          description="Only a current member of this file's clinical safety team may upload a supplier document."
        />
      </Stack>
    );
  }
  if (!data.can_upload) {
    // The server would refuse it: named CSOs review supplier input, so the
    // file needs a team first.
    return (
      <Stack>
        <PageHeader title={title} />
        <StateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="No clinical safety team yet"
          description="A supplier document is reviewed by the file's named CSOs. Adopt this file into an organisation from its Clinical safety team card, then upload the document."
        />
      </Stack>
    );
  }

  const head = data.head_sha;

  async function upload(input: SupplierSourceInput, file: File, confirmClash: boolean) {
    // The version the page opened goes with the upload, retries included.
    if (pending.current) return;
    pending.current = true;
    leaving.startSave();
    setSaving(true);
    setFailure(null);
    problems.clear();
    setFieldErrors({});
    try {
      const saved = await addSource(slug, input, file, head, confirmClash);
      // Straight on to reading its hazard table, unless more was changed
      // during the upload. That page saves nothing until the CSO confirms
      // which column is which.
      const readPath = `${filePath}/sources/${saved.source.id}/read`;
      const uploadedMessage = {
        flash: {
          variant: "success",
          title: "Document uploaded",
          description: `${saved.source.id} is stored in the safety file.`,
        } satisfies PageMessageInput,
      };

      if (!leaving.afterSave(() => void navigate(readPath, { state: uploadedMessage }))) {
        setUploadedBehind(saved.source.id);
      }
    } catch (reason) {
      if (!(reason instanceof ApiError)) {
        setFailure("Something went wrong. Nothing was uploaded; try again.");
        return;
      }
      const errors = reason.fieldErrors;
      if (errors["confirm_clash"] && errors["existing"]) {
        setClashWith(errors["existing"]);
      }
      setFailure(reason.message);
      setFieldErrors(
        Object.fromEntries(
          Object.entries(errors).flatMap(([key, values]) =>
            values[0] && key !== "existing" ? [[key, values[0]]] : [],
          ),
        ),
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={title} />
        {problems.status}
        {uploadedBehind && (
          <FormStatus
            variant="partial_success"
            title={NEWER_EDITS_NOT_SAVED}
            description={`Turva uploaded the document as ${uploadedBehind}, with the details as they were when you pressed Upload. What you changed after that is still here, but it is not saved. To correct the details, upload the document again.`}
            action={{
              label: "Open the uploaded document",
              href: `${filePath}/sources/${uploadedBehind}`,
            }}
          />
        )}
        {failure && (
          <FormStatus
            variant="error"
            title="Document not uploaded"
            description={failure}
            retainsDraft
          />
        )}
        <BodyText>
          Say whose document it is and which version, so anyone reading the file can find the
          same document. The file is kept in the safety file&apos;s history exactly as you
          upload it. It is never published.
        </BodyText>
        <BodyText>
          If the supplier&apos;s terms need it, a CSO named on the clinical safety team can mark
          this file as under a non-disclosure agreement in the{" "}
          <TextLink to={`${filePath}/settings`}>safety file settings</TextLink>.
        </BodyText>
        <SupplierSourceForm
          onSubmit={(input, file, confirmClash) => void upload(input, file, confirmClash)}
          onCancel={() =>
            uploadedBehind
              ? leaving.confirmDiscard(
                  () => void navigate(`${filePath}/sources/${uploadedBehind}/read`),
                  "What you changed after pressing Upload will be thrown away. The document was uploaded as it was when you pressed Upload.",
                )
              : leaving.confirmDiscard(
                  // Back to the list, or to the file while the list would be empty
                  () => void navigate(data.sources.length ? `${filePath}/sources` : filePath),
                  "The details you entered and the file you chose will be thrown away. Nothing has been uploaded.",
                )
          }
          onDraftChange={(changed) => {
            leaving.noteEdit();
            setUnsaved(changed);
          }}
          saving={saving}
          readOnly={uploadedBehind !== null}
          fieldErrors={fieldErrors}
          clashWith={clashWith}
          onProblems={(count) => {
            // The count replaces an earlier refusal: it is about this press.
            setFailure(null);
            problems.report(count);
          }}
        />
        {leaving.guard}
      </Stack>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/*  One document                                                       */
/* ------------------------------------------------------------------ */

export function SupplierSourcePage() {
  const { slug = "", sourceId = "" } = useParams();
  return (
    <OpenedSource key={JSON.stringify([slug, sourceId])} slug={slug} sourceId={sourceId} />
  );
}

function OpenedSource({ slug, sourceId }: { slug: string; sourceId: string }) {
  const [data, setData] = useState<SupplierSourceDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    // A malformed identifier is refused before any request.
    Promise.resolve()
      .then(() => getSource(slug, sourceId, controller.signal))
      .then((loaded) => {
        if (!controller.signal.aborted) setData(loaded);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof Error && !(reason instanceof ApiError)
            ? NOT_FOUND
            : message(reason),
        );
      });

    return () => controller.abort();
  }, [slug, sourceId]);

  if (error) return <LoadFailure title="Supplier document" error={error} />;
  if (!data) return <PageSpinner label="Loading the supplier document" />;

  return <Source data={data} slug={slug} />;
}

function Source({ data, slug }: { data: SupplierSourceDetail; slug: string }) {
  const navigate = useNavigate();
  const { source, safety_file: file } = data;
  const filePath = `/safety-files/${slug}`;
  // Reading needs the team, a document in use, and its original whole.
  const canRead =
    data.can_edit && source.status === "active" && source.original_available !== false;
  const pending = useRef(false);
  const objectUrl = useRef<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Said under the title too; each new try takes the last one's away.
  const showFailure = useReplaceableMessage();
  const [askingToReadAgain, setAskingToReadAgain] = useState(false);
  const readPath = `${filePath}/sources/${source.id}/read`;
  // A new reading starts its review afresh and does not show what was
  // decided on any reading before it, so reading again asks first once
  // there may be anything decided to lose track of. The page knows only how
  // the latest reading's review stands, so an earlier reading counts as
  // possibly decided.
  const latest = data.extractions.find((reading) => reading.id === data.review.extraction);
  const latestItems = latest ? latest.counts.candidates + latest.counts.unreadable : 0;
  const hasDecisions =
    data.extractions.length > 1 ||
    (data.review.extraction !== null && data.review.outstanding.length < latestItems);
  const decidedOn =
    data.extractions.length > 1
      ? "its earlier extractions"
      : (data.review.extraction ?? "the last extraction");

  function readAgain() {
    if (hasDecisions) {
      setAskingToReadAgain(true);
      return;
    }

    void navigate(readPath);
  }

  usePageSublink([
    { parent: "/safety-files", to: filePath, label: file.name },
    { parent: filePath, to: `${filePath}/sources`, label: TITLE },
    { parent: `${filePath}/sources`, to: `${filePath}/sources/${source.id}`, label: source.id },
  ]);

  // Let go of the last file when the page closes.
  useEffect(
    () => () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  async function download() {
    // One request at a time, however quickly the button is pressed.
    if (pending.current) return;
    pending.current = true;
    setDownloading(true);
    setFailure(null);
    showFailure(null);

    try {
      const blob = await downloadSource(slug, source.id, data.head_sha);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(blob);

      const link = window.document.createElement("a");
      link.href = objectUrl.current;
      link.download = `${source.id}.${source.original.media_type === "application/pdf" ? "pdf" : "docx"}`;
      link.click();
    } catch (reason) {
      const why =
        reason instanceof ApiError ? reason.message : "Something went wrong. Try again.";

      setFailure(why);
      showFailure({
        variant: "error",
        title: "Could not download the original",
        description: why,
      });
    } finally {
      pending.current = false;
      setDownloading(false);
    }
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={`${source.id}: ${source.title}`} />
        <SupplierSourceDetailView
          source={source}
          uploadedBy={data.history.at(-1)}
          onDownload={data.can_edit ? () => void download() : undefined}
          downloading={downloading}
          downloadFailure={failure}
        />
        <Stack gap="xs">
          <Heading>What Turva extracted</Heading>
          <BodyText>
            Turva extracts the hazard table in the document, and each row waits for a CSO&apos;s
            decision. Each extraction is numbered EXT-001 onwards. Extracting again adds a new
            one, and every extraction is kept.
          </BodyText>
          {data.review.extraction && (
            <BodyText>
              {data.review.complete
                ? `Review of ${data.review.extraction} is complete: every row has a decision. That does not prove Turva found every hazard in the document.`
                : `Review of ${data.review.extraction}: ${data.review.outstanding.length} of its items still to decide.`}
            </BodyText>
          )}
          <DataTable
            data={data.extractions}
            columns={readingColumns}
            getRowKey={(reading) => reading.id}
            onRowClick={(reading) =>
              void navigate(`${filePath}/sources/${source.id}/extractions/${reading.id}`)
            }
            emptyMessage="Nothing has been extracted from this document yet."
            emptyAction={
              canRead ? (
                <ActionCard
                  icon={<IconTablePlus />}
                  title="Review the hazard extraction"
                  subtitle="Each row of the supplier's hazard table is copied for you to check against the document. Nothing enters the hazard log until you decide."
                  buttonLabel="Review the hazard extraction"
                  onClick={() => void navigate(readPath)}
                />
              ) : undefined
            }
            label="Extractions of this document"
          />
          {canRead && data.extractions.length > 0 && (
            <>
              <BodyText>
                Extract it again only if the column choices were wrong, or Turva has been
                updated since. Every row of a new extraction needs a decision again.
              </BodyText>
              <Group justify="flex-end">
                <IconTextButton
                  icon="refresh"
                  label="Extract it again"
                  variant="outline"
                  onClick={readAgain}
                />
              </Group>
              <ConfirmModal
                opened={askingToReadAgain}
                onClose={() => setAskingToReadAgain(false)}
                onAccept={() => void navigate(readPath)}
                title="Extract from this document again?"
                acceptLabel="Extract it again"
                cancelLabel="Keep this extraction"
                destructive={false}
                icon={<IconAlertTriangle />}
              >
                {`Your decisions on ${decidedOn} stay as they are. Nothing is saved until you save the new extraction. Every row of it needs a decision, and it does not show what you decided before, so a hazard you have already added could be added twice.`}
              </ConfirmModal>
            </>
          )}
        </Stack>
        <Stack gap="xs">
          <Heading>Document history</Heading>
          <AuditTrailTable history={data.history} label="Supplier document history" />
        </Stack>
      </Stack>
    </Box>
  );
}
