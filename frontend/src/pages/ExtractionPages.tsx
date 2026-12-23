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
 * **Supplier extractions** and **each row beside its source** are for anyone
 * who can read the file. Every row is listed, the ones Turva could not
 * read included, with its decision.
 *
 * **Deciding** is for the team, on the latest reading only. Each decision
 * goes with the version the row's page opened, and a refused one keeps the
 * CSO's draft. **Adding a row to the hazard log** opens the hazard form
 * filled in with the supplier's hazard, for the CSO to check and correct,
 * and with its scores empty: the CSO scores it themselves, so the
 * supplier's scores are never carried over.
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
import { FormStatus, useProblemsStatus } from "../components/form/Form";
import {
  EditorIntegrityAlert,
  type EditorIntegrityFailure,
} from "../components/markdown-editor";
import { IconAlertCircle, IconAlertTriangle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { GuidanceNote } from "../components/message-cards";
import { PageOutcomes, PageStateMessage } from "../components/page-message";
import { usePageSublink } from "../components/navigation";
import type { PageMessageInput } from "../components/page-message";
import ExtractionItem from "../components/safety/ExtractionItem";
import HazardForm from "../components/safety/HazardForm";
import { useResponsiblePeople } from "../components/safety/useResponsiblePeople";
import ItemDecision, { type HazardChoice } from "../components/safety/ItemDecision";
import SupplierScores from "../components/safety/SupplierScores";
import ExtractionReview from "../components/safety/ExtractionReview";
import SupplierDocumentFrame from "../components/safety/SupplierDocumentFrame";
import {
  itemHighlight,
  readingHighlight,
  type DocumentHighlight,
} from "../components/safety/supplierDocument";
import {
  countsText,
  tableReadText,
  processLabel,
  decisionText,
  hazardList,
  isCandidate,
  itemName,
  itemsInOrder,
  itemTitle,
  locationText,
  type ExtractionItemData,
} from "../components/safety/extractionText";
import { DataTable } from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { BodyText, PageHeader } from "../components/typography";
import { NEWER_EDITS_NOT_SAVED, useDirtyFormNavigation } from "../components/warnings";
import {
  blankHazard,
  hazardFromSupplierRow,
  getExtraction,
  getFile,
  getSource,
  getSupplierDocument,
  getSupplierPdf,
  hazardOptions,
  isConflict,
  isNotFound,
  previewExtraction,
  recordDecision,
  recordExtraction,
  SUPPLIER_DOCUMENT_TYPES,
  supplierPageUrl,
  supplierPictureUrl,
  type DecisionInput,
  type HazardInput,
  type SupplierDocument,
  type SupplierPdf,
} from "../lib/safety";

const NOT_FOUND =
  "That safety file, document or extraction does not exist, or you do not have access to it.";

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
    return `${source.id} is withdrawn, so nothing more is extracted from it.`;
  }
  const newer = source.superseded_by ? ` by ${source.superseded_by}` : "";
  return `${source.id} has been superseded${newer}, so the hazard table is extracted from the newer version instead.`;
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
      <PageStateMessage
        role="alert"
        icon={<IconAlertCircle />}
        colour="alert"
        title="Could not load the extraction"
        description={error}
      />
    </Stack>
  );
}

type DocumentKind = "word" | "pdf";

/** How Turva shows this document in place: its drawing of a Word document, or a PDF's pages. */
function kindOf(source: SupplierSource): DocumentKind | null {
  if (source.original.media_type === SUPPLIER_DOCUMENT_TYPES[0]) return "word";
  if (source.original.media_type === SUPPLIER_DOCUMENT_TYPES[1]) return "pdf";
  return null;
}

/** What to ask for: the document's kind, at the version the page opened. */
interface DocumentRequest {
  kind: DocumentKind;
  version: string;
}

/**
 * The supplier's whole document, as Turva read it, at the version asked
 * for. Asked for only when there is a request: for the file's team. Nothing
 * else in Turva asks for it.
 */
function useSupplierDocument(slug: string, sourceId: string, request: DocumentRequest | null) {
  const [document, setDocument] = useState<SupplierDocument | SupplierPdf | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kind = request?.kind ?? null;
  const version = request?.version ?? null;

  useEffect(() => {
    if (kind === null || version === null) return;
    const controller = new AbortController();
    const load = kind === "pdf" ? getSupplierPdf : getSupplierDocument;

    load(slug, sourceId, version, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setDocument(loaded);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          `The supplier's document could not be shown here. ${asSentence(message(reason))} Open your own copy.`,
        );
      });

    return () => controller.abort();
  }, [slug, sourceId, kind, version]);

  return { document, error };
}

/** The frame on a reading page, with its pictures from the version the page opened. */
function DocumentFrame({
  slug,
  sourceId,
  request,
  loaded,
  highlight,
}: {
  slug: string;
  sourceId: string;
  request: DocumentRequest;
  loaded: { document: SupplierDocument | SupplierPdf | null; error: string | null };
  highlight: DocumentHighlight | null;
}) {
  const url = request.kind === "pdf" ? supplierPageUrl : supplierPictureUrl;

  return (
    <SupplierDocumentFrame
      document={loaded.document}
      error={loaded.error}
      highlight={highlight}
      pictureUrl={(picture) => url(slug, sourceId, request.version, picture)}
    />
  );
}

/* ------------------------------------------------------------------ */
/*  Reading the hazard table                                           */
/* ------------------------------------------------------------------ */

const READ_TITLE = "Review the hazard extraction";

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
  const kind = opened?.reading ? kindOf(opened.source) : null;
  const request = kind && opened ? { kind, version: opened.head } : null;
  const inPlace = useSupplierDocument(slug, sourceId, request);

  if (error) return <LoadFailure title={READ_TITLE} error={error} />;
  if (!opened) return <PageSpinner label="Reading the supplier's document" />;
  if (opened.source.status !== "active") {
    return (
      <Stack>
        <PageHeader title={READ_TITLE} />
        <PageStateMessage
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
        <PageStateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Read-only safety file"
          description="Only a current member of this file's clinical safety team may start an extraction from a supplier document."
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
          ? "The safety file has changed since this extraction started, so it was not saved. Open the document again and extract it again."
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
          documentView={
            request && (
              <DocumentFrame
                slug={slug}
                sourceId={sourceId}
                request={request}
                loaded={inPlace}
                highlight={readingHighlight(reading.table.locator)}
              />
            )
          }
        />
        <ButtonPair
          acceptLabel="Save this extraction"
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

/**
 * What to ask for to show the supplier's document, for a recorded reading:
 * only for the file's team, who may read the original. Null asks for nothing.
 */
function documentRequest(data: ExtractionDetail | null): DocumentRequest | null {
  const kind = data?.can_edit ? kindOf(data.source) : null;
  return data && kind ? { kind, version: data.head_sha } : null;
}

/**
 * Where review stands, for an extraction: the latest one, or an older one.
 * While items are left, it says how to decide them.
 */
function reviewText(extraction: Extraction, review: ReviewStatus): string {
  if (review.extraction !== extraction.id) {
    return `This is an older extraction. Review carries on with ${review.extraction ?? "the newer one"}.`;
  }
  if (review.complete) {
    return "Review complete: every row has a decision. That does not prove Turva found every hazard in the document.";
  }

  return review.outstanding.length === 1
    ? "Select it below to decide how the hazard is imported."
    : "Select each one below to decide how the hazard is imported.";
}

/**
 * What a saved decision did, carried back to the list as a page message, so
 * the list says so under its title. Revoking is not here: it stays on the
 * row, which is then ready to be decided again.
 */
interface Decided {
  item: string;
  decision: "promoted" | "linked" | "excluded";
  /** The hazards it imported or linked to, by id */
  hazards: string[];
}

/**
 * The navigation state for a saved decision: a flash saying what it did. The
 * hazard ids are plain text: a link's colour cannot be read on the
 * message's green.
 */
function decidedState(decided: Decided): { flash: PageMessageInput } {
  const { item, decision, hazards } = decided;
  const named = hazardList(hazards);
  const imported = decision === "promoted";

  const description =
    decision === "promoted"
      ? `${item} was imported into the hazard log as ${named || "a new hazard"}.`
      : decision === "linked"
        ? `${item} was imported into pre-existing ${named}, already in the hazard log.`
        : `${item} was not imported. It was left out of the hazard log.`;
  const title = imported
    ? hazards.length > 1
      ? "Hazards imported"
      : "Hazard imported"
    : "Decision saved";

  return { flash: { variant: "success", title, description } };
}

const FOUND_TITLE = "Supplier extractions";

function itemColumns(decisions: ExtractionDecisions): Column<ExtractionItemData>[] {
  return [
    { header: "Item", render: (item) => item.id, width: "6rem" },
    { header: "Where", render: (item) => locationText(item.location), width: "11rem" },
    { header: "Supplier's hazard", render: itemName },
    // No fixed width: the two text columns share the spare space by how
    // much each holds, so the progress fits on one line on a wide screen.
    {
      header: "Progress",
      render: (item) => processLabel(item, decisions.standing[item.id]),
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
  const request = documentRequest(data);
  const inPlace = useSupplierDocument(slug, sourceId, request);

  useDocumentTrail(data?.safety_file ?? null, slug, data?.source ?? null, {
    to: runPath,
    label: extractionId,
  });

  if (error) return <LoadFailure title={FOUND_TITLE} error={error} />;
  if (!data) return <PageSpinner label="Loading the supplier extraction" />;

  const { extraction, source } = data;

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={FOUND_TITLE} subtitle={`${source.id}: ${source.title}`} />
        <GuidanceNote
          icon={<IconAlertCircle />}
          title="This list is a proposal, not a decision"
          description="Each row was copied from the supplier's table. Nothing enters the hazard log until a CSO has checked it against the supplier's own words and decided."
        />
        {request && (
          <DocumentFrame
            slug={slug}
            sourceId={sourceId}
            request={request}
            loaded={inPlace}
            highlight={readingHighlight(extraction.table.locator)}
          />
        )}
        <BodyText>
          {[`Extraction ${extraction.id}.`, tableReadText(extraction), countsText(extraction)]
            .filter(Boolean)
            .join(" ")}{" "}
          {reviewText(extraction, data.review)}
        </BodyText>
        <DataTable
          data={itemsInOrder(extraction)}
          columns={itemColumns(data.decisions)}
          getRowKey={(item) => item.id}
          onRowClick={(item) => void navigate(`${runPath}/${item.id}`)}
          label="Rows extracted from the supplier's hazard table"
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
 * The hazards in the file's log, for a link: none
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
  const [unsaved, setUnsaved] = useState(false);
  // True once a decision was recorded after more was changed: the page
  // stays with the newer draft, which is never sent.
  const [recordedBehind, setRecordedBehind] = useState(false);
  // One decision at a time, however quickly it is sent.
  const busy = useRef(false);
  const leaving = useDirtyFormNavigation({ unsaved, saving });
  const runPath = `/safety-files/${slug}/sources/${sourceId}/extractions/${extractionId}`;
  const itemPath = `${runPath}/${itemId}`;
  // The version a decision was saved at. Until the reading comes back at a
  // newer one, the form it was sent from is held, so it cannot send it again.
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const request = documentRequest(data);
  const inPlace = useSupplierDocument(slug, sourceId, request);

  useDocumentTrail(data?.safety_file ?? null, slug, data?.source ?? null, {
    to: itemPath,
    label: itemId,
  });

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
    leaving.startSave();
    setSaving(true);
    setFailure(null);
    try {
      await recordDecision(slug, sourceId, extractionId, input, head);
      setSavedAt(head);

      // Moves on only when nothing was changed after the decision was sent.
      if (leaving.editedSinceSave()) {
        setRecordedBehind(true);
      } else if (input.decision === "revoked") {
        // The row opens again for a fresh decision, with no draft.
        setUnsaved(false);
        readAgain();
      } else {
        leaving.afterSave(
          () =>
            void navigate(runPath, {
              state: decidedState({
                item: input.item,
                decision: input.decision,
                hazards: input.decision === "linked" ? input.hazards : [],
              }),
            }),
        );
      }
    } catch (reason) {
      // The draft stays in the form, for the CSO to compare and send again.
      setFailure(
        isConflict(reason)
          ? "The safety file has changed since you opened this row, so your decision was not saved. Your draft is kept. Open the row again in another tab to see what changed."
          : message(reason),
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader
          title={itemTitle(item)}
          subtitle={`${source.id}, extraction ${extraction.id}: ${locationText(item.location)}`}
        />
        <PageOutcomes>
          {failure && (
            <FormStatus
              variant="error"
              title="Decision not recorded"
              description={failure}
              retainsDraft
            />
          )}
          {recordedBehind && (
            <FormStatus
              variant="partial_success"
              title={NEWER_EDITS_NOT_SAVED}
              description={`Turva recorded the decision on ${item.id} as it was when you pressed the button. What you changed after that is still here, but it is not saved. To change the decision, open the row again.`}
              action={{ label: "Open the row as it is now", href: itemPath }}
            />
          )}
        </PageOutcomes>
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
        {request && (
          <DocumentFrame
            slug={slug}
            sourceId={sourceId}
            request={request}
            loaded={inPlace}
            // The row itself, or the table it came from if the row cannot be placed.
            highlight={
              inPlace.document &&
              itemHighlight(inPlace.document, extraction.table.locator, item)
            }
          />
        )}
        <ItemDecision
          // A new version means a fresh form: a saved decision never leaves its draft behind.
          key={head}
          item={item}
          standing={data.decisions.standing[item.id]}
          canDecide={data.can_edit}
          latest={data.review.extraction === extraction.id}
          hazards={hazards}
          onDecide={(input) => void decide(input)}
          // Choosing to add the row is acted on at once, so the choice is not
          // left behind. Adding another from a decided row is guarded as any
          // link, since a reason to revoke may be typed.
          onPromote={() =>
            data.decisions.standing[item.id]
              ? void navigate(`${itemPath}/add`)
              : leaving.leaveWithoutAsking(() => void navigate(`${itemPath}/add`))
          }
          onDraftChange={(changed) => {
            leaving.noteEdit();
            setUnsaved(changed);
          }}
          saving={saving}
          readOnly={savedAt === head}
        />
        {leaving.guard}
      </Stack>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/*  Adding a row to the hazard log                                     */
/* ------------------------------------------------------------------ */

/*
 * A row Turva read opens the form drafted from the supplier's hazard. A row
 * it could not read opens an empty form: nothing is copied from it, and it
 * is linked to the hazard only as evidence (layout rule 15). Either way the
 * supplier's document is shown above the form, with the row outlined, so
 * the CSO can read off what to take. A row already added can give another
 * hazard, for a row that holds two.
 */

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
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // How many fields need attention, after a press of Save that found
  // problems, said directly below the title.
  const problems = useProblemsStatus();
  const [unsaved, setUnsaved] = useState(false);
  // Where the hazard was added, when the save answered once more was typed:
  // the page stays, and the draft can no longer be saved from here.
  const [addedBehind, setAddedBehind] = useState<{ hazard: string; leave: () => void } | null>(
    null,
  );
  // Turva could not prove the narrative's save: nothing was added, and the
  // draft stays as it is (ADR 0014).
  const [refused, setRefused] = useState<EditorIntegrityFailure | null>(null);
  const busy = useRef(false);
  const leaving = useDirtyFormNavigation({ unsaved, saving });
  const runPath = `/safety-files/${slug}/sources/${sourceId}/extractions/${extractionId}`;
  const itemPath = `${runPath}/${itemId}`;
  const request = documentRequest(data);
  const inPlace = useSupplierDocument(slug, sourceId, request);
  const responsible = useResponsiblePeople(slug);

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

  useDocumentTrail(data?.safety_file ?? null, slug, data?.source ?? null, {
    to: itemPath,
    label: itemId,
  });

  const loadError = error ?? optionsError;
  if (loadError) return <LoadFailure title={ADD_TITLE} error={loadError} />;
  if (!data || !options) return <PageSpinner label="Loading the hazard form" />;

  const item = itemsInOrder(data.extraction).find((each) => each.id === itemId);
  if (!item) return <LoadFailure title={ADD_TITLE} error={NOT_FOUND} />;
  const standing = data.decisions.standing[item.id];
  // Only an outstanding row, or one already added that holds another hazard.
  const decided = standing !== undefined && standing.decision !== "promoted";
  if (!data.can_edit || decided || data.review.extraction !== data.extraction.id) {
    return (
      <Stack>
        <PageHeader title={ADD_TITLE} />
        <PageStateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Not open for a decision"
          description={
            !data.can_edit
              ? "Only a current member of this file's clinical safety team may add a supplier's row to the hazard log."
              : decided
                ? `${item.id} is already decided: ${decisionText(standing)}`
                : "A newer extraction of this document has been saved since this one, so its items are decided on the newer extraction."
          }
        />
      </Stack>
    );
  }

  const head = data.head_sha;
  const read = isCandidate(item);
  // The supplier's hazard, for the CSO to check, naming the person writing it as
  // responsible until they change it. Its scores start empty: the supplier's are
  // shown beside them for comparison, and never carried over (rejected case 9,
  // ADR 0010). A row Turva could not read gives an empty form: nothing is
  // copied from it. The form reads its draft once, when it opens.
  const draft = read
    ? hazardFromSupplierRow(item, user?.email ?? "")
    : blankHazard(user?.email ?? "");

  async function promote(input: HazardInput) {
    if (busy.current) return;
    busy.current = true;
    leaving.startSave();
    setSaving(true);
    setFailure(null);
    setRefused(null);
    problems.clear();
    try {
      const saved = await recordDecision(
        slug,
        sourceId,
        extractionId,
        { item: itemId, decision: "promoted", new_hazard: input },
        head,
      );
      const back = () =>
        void navigate(runPath, {
          state: decidedState({
            item: itemId,
            decision: "promoted",
            hazards: saved.hazard ? [saved.hazard.id] : [],
          }),
        });

      // Moves on only when nothing was typed after Save was pressed.
      if (!leaving.afterSave(back)) {
        setAddedBehind({
          hazard: saved.hazard ? `/safety-files/${slug}/hazards/${saved.hazard.id}` : runPath,
          leave: back,
        });
      }
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 422) {
        setRefused({ kind: "not-saved", detail: reason.message });
        return;
      }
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
    <Box>
      <Stack gap="lg">
        <PageHeader title={ADD_TITLE} subtitle={`${item.id}: ${itemName(item)}`} />
        <PageOutcomes>
          {addedBehind && (
            <FormStatus
              variant="partial_success"
              title={NEWER_EDITS_NOT_SAVED}
              description={`Turva added the hazard to the hazard log as it was when you pressed Save, and recorded the decision on ${item.id}. What you typed after that is still here, but it is not saved. To keep it, open the new hazard and add it there.`}
              action={{ label: "Open the new hazard", href: addedBehind.hazard }}
            />
          )}
          {refused && <EditorIntegrityAlert failure={refused} />}
          {problems.status}
          {failure && (
            <FormStatus
              variant="error"
              title="Hazard not added"
              description={failure}
              retainsDraft
            />
          )}
        </PageOutcomes>
        <BodyText>
          {read
            ? "Please check each entry and then score the hazard for your local deployment. The supplier's scores are shown for comparison and are not carried over."
            : `Nothing is copied from ${item.id}, because Turva could not read it. Read the supplier's row, outlined below, and write the hazard in your own words, then score it for your local deployment. ${item.id} is linked to the hazard as evidence.`}
        </BodyText>
        {request && (
          <DocumentFrame
            slug={slug}
            sourceId={sourceId}
            request={request}
            loaded={inPlace}
            // The row itself, or the table it came from if the row cannot be placed.
            highlight={
              inPlace.document &&
              itemHighlight(inPlace.document, data.extraction.table.locator, item)
            }
          />
        )}
        <HazardForm
          initial={draft}
          options={options}
          responsible={responsible}
          onSubmit={(input) => void promote(input)}
          onDraftChange={(changed) => {
            leaving.noteEdit();
            setUnsaved(changed);
          }}
          onCancel={() =>
            addedBehind
              ? leaving.confirmDiscard(
                  addedBehind.leave,
                  "What you typed after pressing Save will be thrown away. The hazard was added as it was when you pressed Save.",
                )
              : leaving.confirmDiscard(
                  () => void navigate(itemPath),
                  "Your changes to this hazard will be thrown away. Nothing has been added to the hazard log.",
                )
          }
          cancelLabel="Discard draft"
          saving={saving}
          readOnly={addedBehind !== null}
          readOnlyExplained
          reference={head}
          onNarrativeRefused={(why) => {
            setFailure(null);
            setRefused(why);
          }}
          onProblems={(count, narrativeRefused) => {
            // One message about the press: the count replaces an earlier
            // failure, and a refusal the narrative no longer gives. A
            // refusal in the same press keeps the focus, above the count.
            setFailure(null);
            if (!narrativeRefused) setRefused(null);
            problems.report(count, { takesFocus: !narrativeRefused });
          }}
          comparison={
            read && (
              <SupplierScores
                item={item}
                headers={data.extraction.table.headers}
                columnMap={data.extraction.column_map}
              />
            )
          }
        />
        {leaving.guard}
      </Stack>
    </Box>
  );
}
