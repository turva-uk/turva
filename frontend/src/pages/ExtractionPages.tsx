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
 * read included, with its decision.
 *
 * **Deciding** is for the team, on the latest reading only. Each decision
 * goes with the version the row's page opened, and a refused one keeps the
 * CSO's draft. **Adding a row to the hazard log** opens the hazard form
 * empty: the CSO writes the hazard in their own words, and scores it
 * themselves, so the supplier's scores are never carried over.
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
  ExtractionDecisions,
  ExtractionDetail,
  HazardOptions,
  ReviewStatus,
  SafetyFile,
  SupplierSource,
} from "../api/types";
import { useSession } from "../auth/useSession";
import { ButtonPair } from "../components/button";
import { FormStatus } from "../components/form/Form";
import { IconAlertCircle, IconAlertTriangle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { GuidanceNote, StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import ExtractionItem from "../components/safety/ExtractionItem";
import HazardForm from "../components/safety/HazardForm";
import ItemDecision, { type HazardChoice } from "../components/safety/ItemDecision";
import ExtractionReview from "../components/safety/ExtractionReview";
import {
  countsText,
  decisionLabel,
  decisionText,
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
import { BodyText, ExternalTextLink, PageHeader } from "../components/typography";
import {
  blankHazard,
  getExtraction,
  getFile,
  getSource,
  hazardOptions,
  isConflict,
  isNotFound,
  previewExtraction,
  recordDecision,
  recordExtraction,
  type DecisionInput,
  type HazardInput,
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
    return `${source.id} is withdrawn, so Turva does not read it again.`;
  }
  const newer = source.superseded_by ? ` by ${source.superseded_by}` : "";
  return `${source.id} has been superseded${newer}, so Turva reads the newer version instead.`;
}

/** The side bar's trail: the file, its supplier documents, then this document. */
function useDocumentTrail(
  file: SafetyFile | null,
  slug: string,
  source: SupplierSource | null,
) {
  const filePath = `/safety-files/${slug}`;
  const sources = `${filePath}/sources`;

  usePageSublink(
    file && source
      ? [
          { parent: "/safety-files", to: filePath, label: file.name },
          { parent: filePath, to: sources, label: "Supplier documents" },
          { parent: sources, to: `${sources}/${source.id}`, label: source.id },
        ]
      : null,
  );
}

function LoadFailure({ title, error }: { title: string; error: string }) {
  return (
    <Stack maw={960}>
      <PageHeader title={title} />
      <Box role="alert">
        <StateMessage
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load what Turva read"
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
  if (!opened) return <PageSpinner label="Turva is reading the supplier's document" />;
  if (opened.source.status !== "active") {
    return (
      <Stack maw={800}>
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
      <Stack maw={800}>
        <PageHeader title={READ_TITLE} />
        <StateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Read-only safety file"
          description="Only a current member of this file's team may have Turva read a supplier document."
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
          ? "The safety file has changed since Turva read the document, so the reading was not recorded. Open the document again and read it afresh."
          : message(reason),
      );
      busy.current = false;
      setWorking(false);
    }
  }

  return (
    <Box maw={1200}>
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
  // Bumped after a decision is saved, to read the reading again.
  const [reads, setReads] = useState(0);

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
  }, [slug, sourceId, extractionId, reads]);

  return { data, error, readAgain: () => setReads((count) => count + 1) };
}

/** Where review stands, for a reading: the latest one, or an older one. */
function reviewText(extraction: Extraction, review: ReviewStatus): string {
  if (review.extraction !== extraction.id) {
    return `This is an older reading. Review carries on with ${review.extraction ?? "the newer one"}.`;
  }
  if (review.complete) {
    return "Review complete: every row has a decision. That does not prove Turva found every hazard in the document.";
  }

  const left = review.outstanding.length;
  return `${left} ${left === 1 ? "item is" : "items are"} still to decide.`;
}

const FOUND_TITLE = "What Turva found";

function itemColumns(decisions: ExtractionDecisions): Column<ExtractionItemData>[] {
  return [
    { header: "Item", render: (item) => item.id, width: "6rem" },
    { header: "Where", render: (item) => locationText(item.location), width: "11rem" },
    { header: "Supplier's hazard", render: itemName },
    {
      header: "Read",
      render: (item) =>
        isCandidate(item) ? "Read" : `Could not be read: ${UNREADABLE_LABEL[item.reason]}`,
      width: "13rem",
    },
    {
      header: "Decision",
      render: (item) => decisionLabel(decisions.standing[item.id]),
      width: "11rem",
    },
  ];
}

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

  useDocumentTrail(data?.safety_file ?? null, slug, data?.source ?? null);

  if (error) return <LoadFailure title={FOUND_TITLE} error={error} />;
  if (!data) return <PageSpinner label="Loading what Turva found" />;

  const { extraction, source } = data;

  return (
    <Box maw={1200}>
      <Stack gap="lg">
        <PageHeader title={FOUND_TITLE} subtitle={`${source.id}: ${source.title}`} />
        <GuidanceNote
          icon={<IconAlertCircle />}
          title="This list is a proposal, not a reading"
          description="Turva copied each row from the supplier's table without AI or text recognition. Nothing enters the hazard log until a CSO has checked it against the supplier's own words and decided."
        />
        <BodyText>
          Reading {extraction.id}. {countsText(extraction)} Read by{" "}
          {readerText(extraction.extractor)}.
        </BodyText>
        <BodyText>{reviewText(extraction, data.review)}</BodyText>
        <DataTable
          data={itemsInOrder(extraction)}
          columns={itemColumns(data.decisions)}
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

/**
 * The hazards in the file's log, for a link or an acknowledgement: none
 * for a reader, and null when they could not be loaded, which is never an
 * empty log.
 */
function useHazardChoices(slug: string, wanted: boolean): HazardChoice[] | null {
  const [hazards, setHazards] = useState<HazardChoice[] | null>([]);

  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();

    getFile(slug, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setHazards((detail.hazards ?? []).map(({ id, title }) => ({ id, title })));
      })
      .catch(() => {
        if (!controller.signal.aborted) setHazards(null);
      });

    return () => controller.abort();
  }, [slug, wanted]);

  return hazards;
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
  const navigate = useNavigate();
  const { data, error, readAgain } = useExtraction(slug, sourceId, extractionId);
  const hazards = useHazardChoices(slug, data?.can_edit ?? false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // One decision at a time, however quickly it is sent.
  const busy = useRef(false);
  const itemPath = `/safety-files/${slug}/sources/${sourceId}/extractions/${extractionId}/${itemId}`;
  // The version a decision was saved at. Until the reading comes back at a
  // newer one, the form it was sent from is held, so it cannot send it again.
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useDocumentTrail(data?.safety_file ?? null, slug, data?.source ?? null);

  if (error) return <LoadFailure title={FOUND_TITLE} error={error} />;
  if (!data) return <PageSpinner label="Loading the supplier's row" />;

  const { extraction, source } = data;
  const item = itemsInOrder(extraction).find((each) => each.id === itemId);
  if (!item) return <LoadFailure title={FOUND_TITLE} error={NOT_FOUND} />;

  const head = data.head_sha;
  const held = saving || savedAt === head;

  async function decide(input: DecisionInput) {
    if (busy.current || held) return;
    busy.current = true;
    setSaving(true);
    setFailure(null);
    try {
      await recordDecision(slug, sourceId, extractionId, input, head);
      setSavedAt(head);
      readAgain();
    } catch (reason) {
      // The draft stays in the form, for the CSO to compare and send again.
      setFailure(
        isConflict(reason)
          ? "The safety file has changed since you opened this row, so your decision was not recorded. Your draft is kept. Open the row again in another tab to see what changed."
          : message(reason),
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Box maw={1200}>
      <Stack gap="lg">
        <PageHeader
          title={itemTitle(item)}
          subtitle={`${source.id}, reading ${extraction.id}: ${locationText(item.location)}`}
        />
        {failure && (
          <FormStatus
            variant="error"
            title="Decision not recorded"
            description={failure}
            retainsDraft
          />
        )}
        <BodyText>
          {isCandidate(item)
            ? "Check what Turva read against the supplier's row. Each field should be the supplier's words, unchanged."
            : "Turva could not read this part of the supplier's document. Check it in the document itself."}
        </BodyText>
        <ExtractionItem
          item={item}
          headers={extraction.table.headers}
          columnMap={extraction.column_map}
        />
        <ItemDecision
          // A new version means a fresh form: a saved decision never leaves its draft behind.
          key={head}
          item={item}
          standing={data.decisions.standing[item.id]}
          canDecide={data.can_edit}
          latest={data.review.extraction === extraction.id}
          hazards={hazards}
          onDecide={(input) => void decide(input)}
          onPromote={() => void navigate(`${itemPath}/add`)}
          saving={held}
        />
      </Stack>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/*  Adding a row to the hazard log, in the CSO's own words             */
/* ------------------------------------------------------------------ */

const ADD_TITLE = "Add it to the hazard log";

export function ExtractionPromotePage() {
  const { slug = "", sourceId = "", extractionId = "", itemId = "" } = useParams();
  return (
    <OpenedPromotion
      key={JSON.stringify([slug, sourceId, extractionId, itemId])}
      slug={slug}
      sourceId={sourceId}
      extractionId={extractionId}
      itemId={itemId}
    />
  );
}

function OpenedPromotion({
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
  const navigate = useNavigate();
  const { user } = useSession();
  const { data, error } = useExtraction(slug, sourceId, extractionId);
  const [options, setOptions] = useState<HazardOptions | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  // A new hazard names the person writing it as responsible, until they change it.
  // Its scores start empty: the supplier's are never carried over (rejected case 9).
  const [blank] = useState(() => ({ ...blankHazard(), owner: user?.email ?? "" }));
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = useRef(false);
  const itemPath = `/safety-files/${slug}/sources/${sourceId}/extractions/${extractionId}/${itemId}`;

  useEffect(() => {
    const controller = new AbortController();

    hazardOptions(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setOptions(loaded);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setOptionsError(message(reason));
      });

    return () => controller.abort();
  }, []);

  useDocumentTrail(data?.safety_file ?? null, slug, data?.source ?? null);

  const loadError = error ?? optionsError;
  if (loadError) return <LoadFailure title={ADD_TITLE} error={loadError} />;
  if (!data || !options) return <PageSpinner label="Loading the hazard form" />;

  const item = data.extraction.candidates.find((each) => each.id === itemId);
  if (!item) return <LoadFailure title={ADD_TITLE} error={NOT_FOUND} />;
  const standing = data.decisions.standing[item.id];
  if (!data.can_edit || standing || data.review.extraction !== data.extraction.id) {
    return (
      <Stack maw={800}>
        <PageHeader title={ADD_TITLE} />
        <StateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Not open for a decision"
          description={
            !data.can_edit
              ? "Only a current member of this file's team may add a supplier's row to the hazard log."
              : standing
                ? `${item.id} is already decided: ${decisionText(standing)}`
                : "The document has been read again since this reading, so its items are decided on the newer reading."
          }
        />
      </Stack>
    );
  }

  const head = data.head_sha;

  async function promote(input: HazardInput) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setFailure(null);
    try {
      const saved = await recordDecision(
        slug,
        sourceId,
        extractionId,
        { item: itemId, decision: "promoted", new_hazard: input },
        head,
      );
      if (saved.hazard) void navigate(`/safety-files/${slug}/hazards/${saved.hazard.id}`);
      else void navigate(itemPath);
    } catch (reason) {
      setFailure(
        isConflict(reason)
          ? "The safety file has changed since you opened this form, so the hazard was not added. Your draft is kept. Open the row again in another tab to see what changed."
          : message(reason),
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Box maw={800}>
      <Stack gap="lg">
        <PageHeader title={ADD_TITLE} subtitle={`${item.id}: ${itemName(item)}`} />
        {failure && (
          <FormStatus
            variant="error"
            title="Hazard not added"
            description={failure}
            retainsDraft
          />
        )}
        <BodyText>
          Write the hazard in your own words, correcting the supplier&apos;s where they are
          wrong, and score it for this deployment. The supplier&apos;s scores stay on the
          row&apos;s page and are not carried over. Saving adds the hazard and records your
          decision together.
        </BodyText>
        <ExternalTextLink href={itemPath}>
          Open the supplier&apos;s row in another tab without losing this draft
        </ExternalTextLink>
        <HazardForm
          initial={blank}
          options={options}
          onSubmit={(input) => void promote(input)}
          onCancel={() => void navigate(itemPath)}
          cancelLabel="Discard draft"
          saving={saving}
          reference={head}
        />
      </Stack>
    </Box>
  );
}
