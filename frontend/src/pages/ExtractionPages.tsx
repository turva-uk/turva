/**
 * What Turva read from a supplier's document: reading its hazard table,
 * the rows of one recorded reading, and one row beside its source.
 *
 * **Reading** is for the file's team. Turva reads the original with its
 * own guess at which column is which; the CSO corrects the map, Turva
 * reads again, and the CSO records the reading. Only the map is sent:
 * the server reads the original afresh, so what is recorded is always
 * Turva's own reading of the exact bytes. The recording carries the
 * version the first reading was made at, so a reading of a file that has
 * moved on is refused rather than recorded against a version nobody saw.
 *
 * **What Turva found** and **each row beside its source** are for anyone
 * who can read the file. Every row is listed, the ones Turva could not
 * read included, and nothing here adds to the hazard log.
 *
 * The trail stops at the document, three below Safety files, as the side
 * bar shows no deeper.
 */

import { Box, Stack } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import type {
  ColumnMap,
  Extraction,
  ExtractionDetail,
  SafetyFile,
  SupplierSource,
} from "../api/types";
import { ButtonPair } from "../components/button";
import { FormStatus } from "../components/form/Form";
import { IconAlertCircle, IconAlertTriangle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { GuidanceNote, StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import ExtractionItem from "../components/safety/ExtractionItem";
import ExtractionReview from "../components/safety/ExtractionReview";
import {
  countsText,
  isCandidate,
  itemName,
  itemsInOrder,
  itemTitle,
  locationText,
  readerText,
  UNREADABLE_LABEL,
  type ExtractionItemData,
} from "../components/safety/extractionText";
import { DataTable } from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { BodyText, PageHeader } from "../components/typography";
import {
  getExtraction,
  getSource,
  isConflict,
  isNotFound,
  previewExtraction,
  recordExtraction,
} from "../lib/safety";

const NOT_FOUND =
  "That safety file, document or reading does not exist, or you do not have access to it.";

function message(reason: unknown): string {
  if (isNotFound(reason)) return NOT_FOUND;
  if (reason instanceof ApiError) return reason.message;
  // A malformed identifier is refused before any request is made.
  return reason instanceof Error ? NOT_FOUND : "Something went wrong.";
}

/** A server's message as a sentence, so another can follow it. */
function asSentence(text: string): string {
  return /[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;
}

/** Why Turva does not read a document that is no longer in use. */
function notInUse(source: SupplierSource): string {
  if (source.status === "withdrawn") {
    return `${source.id} is withdrawn, so it is not read again.`;
  }
  const newer = source.superseded_by ? ` by ${source.superseded_by}` : "";
  return `${source.id} has been superseded${newer}, so the newer version is read instead.`;
}

/**
 * The side bar's trail: the file, its supplier documents, then this
 * document, and then the page beneath the document when there is one: an
 * extraction, or one of its items. An item's page leaves the extraction
 * out, since the page names it, and its add form stops at the item.
 */
function useDocumentTrail(
  file: SafetyFile | null,
  slug: string,
  source: SupplierSource | null,
  beneath?: { to: string; label: string },
) {
  const filePath = `/safety-files/${slug}`;
  const sources = `${filePath}/sources`;
  const sourcePath = source ? `${sources}/${source.id}` : "";

  usePageSublink(
    file && source
      ? [
          { parent: "/safety-files", to: filePath, label: file.name },
          { parent: filePath, to: sources, label: "Supplier documents" },
          { parent: sources, to: sourcePath, label: source.id },
          ...(beneath ? [{ parent: sourcePath, ...beneath }] : []),
        ]
      : null,
  );
}

function LoadFailure({ title, error }: { title: string; error: string }) {
  return (
    <Stack>
      <PageHeader title={title} />
      <Box role="alert">
        <StateMessage
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load the reading"
          description={error}
        />
      </Box>
    </Stack>
  );
}

/* ------------------------------------------------------------------ */
/*  Reading the hazard table                                           */
/* ------------------------------------------------------------------ */

const READ_TITLE = "Read the hazard table";

export function ExtractionReadPage() {
  const { slug = "", sourceId = "" } = useParams();
  return (
    <OpenedReading key={JSON.stringify([slug, sourceId])} slug={slug} sourceId={sourceId} />
  );
}

interface Opened {
  file: SafetyFile;
  source: SupplierSource;
  canEdit: boolean;
  /** The first reading, or null for someone who may not read the original */
  reading: Extraction | null;
  /** The version the first reading was made at: the one a recording is made against */
  head: string;
}

function OpenedReading({ slug, sourceId }: { slug: string; sourceId: string }) {
  const navigate = useNavigate();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [reading, setReading] = useState<Extraction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  // One request at a time, however quickly the controls are used: set
  // before the first await, where a disabled button is not yet drawn.
  const busy = useRef(false);
  const sourcePath = `/safety-files/${slug}/sources/${sourceId}`;

  useEffect(() => {
    const controller = new AbortController();

    async function open(): Promise<Opened> {
      const detail = await getSource(slug, sourceId, controller.signal);
      const base = {
        file: detail.safety_file,
        source: detail.source,
        canEdit: detail.can_edit,
      };
      // Only the team may have the original read, and only of a document in
      // use: ask nothing of the server otherwise.
      if (!detail.can_edit || detail.source.status !== "active") {
        return { ...base, reading: null, head: detail.head_sha };
      }

      const first = await previewExtraction(slug, sourceId);
      return { ...base, reading: first.extraction, head: first.head_sha };
    }

    open()
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setOpened(loaded);
        setReading(loaded.reading);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(message(reason));
      });

    return () => controller.abort();
  }, [slug, sourceId]);

  useDocumentTrail(opened?.file ?? null, slug, opened?.source ?? null);

  if (error) return <LoadFailure title={READ_TITLE} error={error} />;
  if (!opened) return <PageSpinner label="Reading the supplier's document" />;
  if (opened.source.status !== "active") {
    return (
      <Stack>
        <PageHeader title={READ_TITLE} />
        <StateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Not in use"
          description={notInUse(opened.source)}
        />
      </Stack>
    );
  }
  if (!opened.canEdit || !reading) {
    return (
      <Stack>
        <PageHeader title={READ_TITLE} />
        <StateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Read-only safety file"
          description="Only a current member of this file's team may start a reading of a supplier document."
        />
      </Stack>
    );
  }

  const head = opened.head;

  async function readAgain(columnMap: ColumnMap) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setFailure(null);
    try {
      const next = await previewExtraction(slug, sourceId, columnMap);
      setReading(next.extraction);
    } catch (reason) {
      // The map shown stays the one the rows below were read with.
      setFailure(`${asSentence(message(reason))} The columns are as they were.`);
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }

  async function record(columnMap: ColumnMap) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setFailure(null);
    try {
      const saved = await recordExtraction(slug, sourceId, columnMap, head);
      void navigate(`${sourcePath}/extractions/${saved.extraction.id}`);
    } catch (reason) {
      setFailure(
        isConflict(reason)
          ? "The safety file has changed since the document was read, so the reading was not recorded. Open the document again and read it afresh."
          : message(reason),
      );
      busy.current = false;
      setWorking(false);
    }
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader
          title={READ_TITLE}
          subtitle={`${opened.source.id}: ${opened.source.title}`}
        />
        {failure && (
          <FormStatus variant="error" title="Not done" description={failure} retainsDraft />
        )}
        <ExtractionReview
          extraction={reading}
          onColumnMapChange={(columnMap) => void readAgain(columnMap)}
          disabled={working}
        />
        <ButtonPair
          acceptLabel="Record this reading"
          cancelLabel="Cancel"
          onAccept={() => void record(reading.column_map)}
          onCancel={() => void navigate(sourcePath)}
          acceptLoading={working}
          acceptDisabled={working}
        />
      </Stack>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/*  One recorded reading, and one row of it                            */
/* ------------------------------------------------------------------ */

function useExtraction(slug: string, sourceId: string, extractionId: string) {
  const [data, setData] = useState<ExtractionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    Promise.resolve()
      .then(() => getExtraction(slug, sourceId, extractionId, controller.signal))
      .then((loaded) => {
        if (!controller.signal.aborted) setData(loaded);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(message(reason));
      });

    return () => controller.abort();
  }, [slug, sourceId, extractionId]);

  return { data, error };
}

const FOUND_TITLE = "What Turva found";

const itemColumns: Column<ExtractionItemData>[] = [
  { header: "Item", render: (item) => item.id, width: "6rem" },
  { header: "Where", render: (item) => locationText(item.location), width: "11rem" },
  { header: "Supplier's hazard", render: itemName },
  {
    header: "Read",
    render: (item) =>
      isCandidate(item) ? "Read" : `Could not be read: ${UNREADABLE_LABEL[item.reason]}`,
    width: "14rem",
  },
];

export function ExtractionPage() {
  const { slug = "", sourceId = "", extractionId = "" } = useParams();
  return (
    <OpenedExtraction
      key={JSON.stringify([slug, sourceId, extractionId])}
      slug={slug}
      sourceId={sourceId}
      extractionId={extractionId}
    />
  );
}

function OpenedExtraction({
  slug,
  sourceId,
  extractionId,
}: {
  slug: string;
  sourceId: string;
  extractionId: string;
}) {
  const navigate = useNavigate();
  const { data, error } = useExtraction(slug, sourceId, extractionId);
  const runPath = `/safety-files/${slug}/sources/${sourceId}/extractions/${extractionId}`;

  useDocumentTrail(data?.safety_file ?? null, slug, data?.source ?? null, {
    to: runPath,
    label: extractionId,
  });

  if (error) return <LoadFailure title={FOUND_TITLE} error={error} />;
  if (!data) return <PageSpinner label="Loading what Turva found" />;

  const { extraction, source } = data;

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={FOUND_TITLE} subtitle={`${source.id}: ${source.title}`} />
        <GuidanceNote
          icon={<IconAlertCircle />}
          title="This list is a proposal, not a reading"
          description="Each row was copied from the supplier's table without AI or text recognition. Nothing enters the hazard log until a CSO has checked it against the supplier's own words and decided."
        />
        <BodyText>
          Reading {extraction.id}. {countsText(extraction)} Read by{" "}
          {readerText(extraction.extractor)}.
        </BodyText>
        <DataTable
          data={itemsInOrder(extraction)}
          columns={itemColumns}
          getRowKey={(item) => item.id}
          onRowClick={(item) => void navigate(`${runPath}/${item.id}`)}
          label="Rows read from the supplier's hazard table"
        />
      </Stack>
    </Box>
  );
}

export function ExtractionItemPage() {
  const { slug = "", sourceId = "", extractionId = "", itemId = "" } = useParams();
  return (
    <OpenedItem
      key={JSON.stringify([slug, sourceId, extractionId, itemId])}
      slug={slug}
      sourceId={sourceId}
      extractionId={extractionId}
      itemId={itemId}
    />
  );
}

function OpenedItem({
  slug,
  sourceId,
  extractionId,
  itemId,
}: {
  slug: string;
  sourceId: string;
  extractionId: string;
  itemId: string;
}) {
  const { data, error } = useExtraction(slug, sourceId, extractionId);

  useDocumentTrail(data?.safety_file ?? null, slug, data?.source ?? null, {
    to: itemPath,
    label: itemId,
  });

  if (error) return <LoadFailure title={FOUND_TITLE} error={error} />;
  if (!data) return <PageSpinner label="Loading the supplier's row" />;

  const { extraction, source } = data;
  const item = itemsInOrder(extraction).find((each) => each.id === itemId);
  if (!item) return <LoadFailure title={FOUND_TITLE} error={NOT_FOUND} />;

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader
          title={itemTitle(item)}
          subtitle={`${source.id}, reading ${extraction.id}: ${locationText(item.location)}`}
        />
        <BodyText>
          {isCandidate(item)
            ? "Check each field against the supplier's row. It should be the supplier's words, unchanged."
            : "This part of the supplier's document could not be read. Check it in the document itself."}
        </BodyText>
        <ExtractionItem
          item={item}
          headers={extraction.table.headers}
          columnMap={extraction.column_map}
        />
      </Stack>
    </Box>
  );
}
