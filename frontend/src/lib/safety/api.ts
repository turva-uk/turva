/**
 * Typed calls to Turva's safety routes.
 *
 * Every call goes through `api` in `@/api/client`, so the CSRF header,
 * the session cookie and the errors are the client's, never repeated
 * here. Every write sends `expected_head`, the `head_sha` the caller
 * read: the server refuses a write without it, and answers 409 when the
 * file has moved on since, so a stale form cannot overwrite somebody
 * else's change.
 *
 * Nothing here can send a risk level. The inputs carry severity and
 * likelihood only, and `previewAssessment` asks the server for the level
 * a form shows, so the server's matrix is the only one (TH-008).
 *
 * Only routes Turva has are here. The components for features it lacks
 * take their data as props.
 */

import { api, ApiError, apiUrl } from "@/api/client";
import { isRiskScore } from "./risk";
import type {
  ColumnMap,
  DecisionWrite,
  ExtractionDetail,
  ExtractionWrite,
  GiveMitigationInput,
  HazardDetail,
  HazardOptions,
  ListedSafetyFile,
  MemberMitigation,
  MitigationDelegation,
  MitigationDetail,
  MitigationOptions,
  SafetyDocumentDetail,
  SafetyDocumentSave,
  SafetyFile,
  SafetyFileDetail,
  SupplierDocument,
  SupplierPage,
  SupplierPdf,
  SupplierSourceDetail,
  SupplierSourceList,
  SupplierSourceWrite,
  TakeBackMitigationInput,
  UnavailableSafetyFile,
  EvidenceSubmission,
  ReturnEvidenceInput,
  SubmitEvidenceInput,
  VerifyEvidenceInput,
  RecordWorkshopInput,
  SaveWorkshopMinutesInput,
  WorkshopMinutes,
  WorkshopRecord,
} from "@/api/types";
import type { SaveEntry } from "@/components/markdown-editor/blocks";

import type {
  AssessmentPreview,
  DecisionInput,
  HazardInput,
  HazardWrite,
  MitigationInput,
  MitigationWrite,
  RiskScore,
  SafetyFileInput,
  SupplierSourceInput,
} from "./types";
import { SUPPLIER_DOCUMENT_TYPES } from "./types";

const FILES = "/safety-files/";

/** Identifiers are data, never URL syntax. Match Django's ASCII slug alphabet. */
function routeIdentifier(value: string, kind: string): string {
  if (typeof value !== "string" || value.length === 0 || /[^a-zA-Z0-9_-]/.test(value)) {
    throw new Error(`Invalid ${kind} identifier.`);
  }
  return encodeURIComponent(value);
}

/** Reject dot segments/separators before browser or proxy URL normalisation. */
function filePath(slug: string): string {
  return `${FILES}${routeIdentifier(slug, "safety-file")}/`;
}

/** One route boundary for document requests and navigation; not an access grant. */
export function documentPath(slug: string, key: string): string {
  return `${filePath(slug)}documents/${routeIdentifier(key, "document")}/`;
}

/**
 * One of a file's documents, as the typed nodes the server built from its
 * committed Markdown, with the commit it was read at.
 *
 * With `since`, the version an editor opened, the answer also says who
 * changed which part after it, in `changed_since`, for somebody who may
 * edit. Turva refuses a `since` that is not an earlier version of the file.
 *
 * @throws Error before any request if the slug or key is not an identifier,
 *   or `since` is not a full commit reference.
 */
export function getDocument(
  slug: string,
  key: string,
  signal?: AbortSignal,
  since?: string,
): Promise<SafetyDocumentDetail> {
  const path = documentPath(slug, key);

  if (since === undefined) return api.get<SafetyDocumentDetail>(path, signal);
  if (!/^[a-f0-9]{40}$/.test(since)) {
    throw new Error("The version to compare from is not a full commit reference.");
  }

  return api.get<SafetyDocumentDetail>(`${path}?since=${since}`, signal);
}

/**
 * Save a document's parts against the version the editor opened. Turva
 * answers with the document read afresh, as `getDocument` gives it, so the
 * page shows what Git now holds.
 *
 * `expectedHead` is the `head_sha` the blocks were read with, never a
 * fresher one: a document that changed since is refused with a 409, and
 * the draft is kept (ADR 0004).
 *
 * @throws Error before any request if the slug or key is not an identifier.
 * @throws ApiError when Turva does not save it.
 */
export function saveDocument(
  slug: string,
  key: string,
  entries: SaveEntry[],
  expectedHead: string,
): Promise<SafetyDocumentDetail> {
  const body: SafetyDocumentSave = { expected_head: expectedHead, entries };

  return api.put<SafetyDocumentDetail>(documentPath(slug, key), body);
}

/* ------------------------------------------------------------------ */
/*  Files                                                              */
/* ------------------------------------------------------------------ */

/**
 * The safety files the signed-in person may see, and any of their
 * organisation's files that are unavailable because their team cannot be
 * read.
 */
export function listFiles(signal?: AbortSignal): Promise<ListedSafetyFile[]> {
  return api.get<ListedSafetyFile[]>(FILES, signal);
}

/** Whether a listed file is unavailable, so it cannot be opened. */
export function isUnavailable(file: ListedSafetyFile): file is UnavailableSafetyFile {
  return "unavailable" in file && file.unavailable;
}

/** Creates a safety file from its template. */
export function createFile(input: SafetyFileInput): Promise<SafetyFile> {
  return api.post<SafetyFile>(FILES, input);
}

/** One file, read from its repository: hazards, mitigations, history and `head_sha`. */
export async function getFile(slug: string, signal?: AbortSignal): Promise<SafetyFileDetail> {
  return api.get<SafetyFileDetail>(filePath(slug), signal);
}

/** The file as a PDF, at the version the caller read. */
export async function downloadPdf(slug: string, headSha: string): Promise<Blob> {
  return api.download(`${filePath(slug)}pdf/?expected_head=${encodeURIComponent(headSha)}`);
}

/* ------------------------------------------------------------------ */
/*  Hazards                                                            */
/* ------------------------------------------------------------------ */

/** Records a new hazard. */
export async function addHazard(
  slug: string,
  input: HazardInput,
  headSha: string,
): Promise<HazardWrite> {
  return api.post<HazardWrite>(`${filePath(slug)}hazards/`, {
    ...input,
    expected_head: headSha,
  });
}

/**
 * `?since=` for a version the person opened, checked to be a full commit
 * reference, or nothing when no version is given.
 */
function sinceQuery(since: string | undefined): string {
  if (since === undefined) return "";
  if (!/^[a-f0-9]{40}$/.test(since)) {
    throw new Error("The version to compare from is not a full commit reference.");
  }

  return `?since=${since}`;
}

/**
 * One hazard, with its mitigations and its own history. With `since`, the
 * version a form opened, it also says who changed what after it.
 */
export async function getHazard(
  slug: string,
  hazardId: string,
  signal?: AbortSignal,
  since?: string,
): Promise<HazardDetail> {
  const query = sinceQuery(since);

  return api.get<HazardDetail>(
    `${filePath(slug)}hazards/${routeIdentifier(hazardId, "hazard")}/${query}`,
    signal,
  );
}

/** Saves a change to a hazard. Fields left out stay as they are. */
export async function updateHazard(
  slug: string,
  hazardId: string,
  input: Partial<HazardInput>,
  headSha: string,
): Promise<HazardWrite> {
  return api.patch<HazardWrite>(
    `${filePath(slug)}hazards/${routeIdentifier(hazardId, "hazard")}/`,
    {
      ...input,
      expected_head: headSha,
    },
  );
}

/* ------------------------------------------------------------------ */
/*  Mitigations                                                        */
/* ------------------------------------------------------------------ */

/** Records a new mitigation. */
export async function addMitigation(
  slug: string,
  input: MitigationInput,
  headSha: string,
): Promise<MitigationWrite> {
  return api.post<MitigationWrite>(`${filePath(slug)}mitigations/`, {
    ...input,
    expected_head: headSha,
  });
}

/** One mitigation, with the hazards it controls and its own history, and `since` as for `getHazard`. */
export async function getMitigation(
  slug: string,
  mitigationId: string,
  signal?: AbortSignal,
  since?: string,
): Promise<MitigationDetail> {
  const query = sinceQuery(since);

  return api.get<MitigationDetail>(
    `${filePath(slug)}mitigations/${routeIdentifier(mitigationId, "mitigation")}/${query}`,
    signal,
  );
}

/** Gives a mitigation to a member of the file's organisation (ADR 0015). */
export async function giveMitigation(
  slug: string,
  mitigationId: string,
  input: GiveMitigationInput,
): Promise<{ delegations: MitigationDelegation[]; head_sha: string }> {
  return api.post(
    `${filePath(slug)}mitigations/${routeIdentifier(mitigationId, "mitigation")}/members/`,
    input,
  );
}

/** The workshops a file records, and whether the reader may record one (ADR 0019). */
export async function getWorkshops(
  slug: string,
  signal?: AbortSignal,
): Promise<WorkshopRecord> {
  return api.get<WorkshopRecord>(`${filePath(slug)}workshops/`, signal);
}

/** Records when a workshop was held, and optionally when the next is due by and its details. */
export async function recordWorkshop(
  slug: string,
  input: RecordWorkshopInput,
): Promise<WorkshopRecord> {
  return api.post<WorkshopRecord>(`${filePath(slug)}workshops/`, input);
}

function minutesPath(slug: string, number: number): string {
  if (!Number.isInteger(number) || number < 1) throw new Error("Not a workshop number");

  return `${filePath(slug)}workshops/${number}/minutes/`;
}

/** One workshop, by its number, with its minutes. */
export async function getWorkshopMinutes(
  slug: string,
  number: number,
  signal?: AbortSignal,
): Promise<WorkshopMinutes> {
  return api.get<WorkshopMinutes>(minutesPath(slug, number), signal);
}

/** Saves one workshop's minutes, against the version the person opened. */
export async function saveWorkshopMinutes(
  slug: string,
  number: number,
  input: SaveWorkshopMinutesInput,
): Promise<WorkshopMinutes> {
  return api.put<WorkshopMinutes>(minutesPath(slug, number), input);
}

/** Takes a mitigation back from one member. The answer holds nothing of it. */
export async function takeBackMitigation(
  slug: string,
  mitigationId: string,
  membershipId: string,
  input: TakeBackMitigationInput,
): Promise<{ head_sha: string }> {
  return api.post(
    `${filePath(slug)}mitigations/${routeIdentifier(mitigationId, "mitigation")}/members/${encodeURIComponent(membershipId)}/take-back/`,
    input,
  );
}

/**
 * A member sends evidence for a mitigation delegated to them (ADR 0018).
 * It waits for a CSO's decision, and replaces any submission of theirs
 * still waiting on that mitigation.
 */
export async function submitEvidence(
  slug: string,
  mitigationId: string,
  input: SubmitEvidenceInput,
): Promise<{ id: string; submissions: EvidenceSubmission[]; head_sha: string }> {
  return api.post(
    `${filePath(slug)}mitigations/${routeIdentifier(mitigationId, "mitigation")}/evidence/`,
    input,
  );
}

function decisionPath(slug: string, mitigationId: string, submissionId: string): string {
  return `${filePath(slug)}mitigations/${routeIdentifier(mitigationId, "mitigation")}/evidence/${encodeURIComponent(submissionId)}/`;
}

/**
 * A CSO on the team verifies a waiting submission: the mitigation becomes
 * verified, with the submission as its evidence.
 */
export async function verifyEvidence(
  slug: string,
  mitigationId: string,
  submissionId: string,
  input: VerifyEvidenceInput,
): Promise<{ submissions: EvidenceSubmission[]; head_sha: string }> {
  return api.post(`${decisionPath(slug, mitigationId, submissionId)}verify/`, input);
}

/** A CSO on the team returns a waiting submission, with a reason. The mitigation is unchanged. */
export async function returnEvidence(
  slug: string,
  mitigationId: string,
  submissionId: string,
  input: ReturnEvidenceInput,
): Promise<{ submissions: EvidenceSubmission[]; head_sha: string }> {
  return api.post(`${decisionPath(slug, mitigationId, submissionId)}return/`, input);
}

/** A member's read of one mitigation they were given, and nothing else of the file. */
export async function getMemberMitigation(
  slug: string,
  mitigationId: string,
  signal?: AbortSignal,
): Promise<MemberMitigation> {
  return api.get<MemberMitigation>(
    `${filePath(slug)}mitigations/${routeIdentifier(mitigationId, "mitigation")}/as-member/`,
    signal,
  );
}

/** Saves a change to a mitigation. Fields left out stay as they are. */
export async function updateMitigation(
  slug: string,
  mitigationId: string,
  input: Partial<MitigationInput>,
  headSha: string,
): Promise<MitigationWrite> {
  return api.patch<MitigationWrite>(
    `${filePath(slug)}mitigations/${routeIdentifier(mitigationId, "mitigation")}/`,
    { ...input, expected_head: headSha },
  );
}

/* ------------------------------------------------------------------ */
/*  Options and the risk preview                                       */
/* ------------------------------------------------------------------ */

/** The severity and likelihood scales, with labels, and the hazard statuses. */
export function hazardOptions(signal?: AbortSignal): Promise<HazardOptions> {
  return api.get<HazardOptions>("/hazard-options/", signal);
}

/**
 * Where the people a file's hazards and mitigations may name as responsible
 * are served. Only somebody who may edit the file gets them; anyone else
 * gets a 404, so the route never says who holds an account.
 */
export function responsiblePeoplePath(slug: string): string {
  return `${filePath(slug)}responsible-people/`;
}

/** The mitigation statuses and control types. */
export function mitigationOptions(signal?: AbortSignal): Promise<MitigationOptions> {
  return api.get<MitigationOptions>("/mitigation-options/", signal);
}

/**
 * The risk level the server derives from a severity and likelihood,
 * before anything is saved. What a form shows while somebody chooses.
 */
export async function previewAssessment(
  severity: RiskScore,
  likelihood: RiskScore,
  signal?: AbortSignal,
): Promise<AssessmentPreview> {
  if (!isRiskScore(severity) || !isRiskScore(likelihood)) {
    throw new Error("Assessment scores must be integers from 1 to 5.");
  }
  return api.get<AssessmentPreview>(
    `/assessment-preview/?severity=${severity}&likelihood=${likelihood}`,
    signal,
  );
}

/* ------------------------------------------------------------------ */
/*  Failures                                                           */
/* ------------------------------------------------------------------ */

/** The file moved on since it was read: somebody else saved first. */
export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

/* ------------------------------------------------------------------ */
/*  Supplier documents                                                 */
/* ------------------------------------------------------------------ */

function sourcePath(slug: string, sourceId: string): string {
  if (!/^SRC-[0-9]{3}$/.test(sourceId)) throw new Error("Invalid supplier source identifier.");
  return `${filePath(slug)}sources/${sourceId}/`;
}

/** The supplier documents a file records, and whether each original is held. */
export function listSources(slug: string, signal?: AbortSignal): Promise<SupplierSourceList> {
  return api.get<SupplierSourceList>(`${filePath(slug)}sources/`, signal);
}

/** One supplier document, with its history. */
export function getSource(
  slug: string,
  sourceId: string,
  signal?: AbortSignal,
): Promise<SupplierSourceDetail> {
  return api.get<SupplierSourceDetail>(sourcePath(slug, sourceId), signal);
}

/**
 * Uploads a supplier document. `confirmClash` keeps a second document
 * that states the same supplier reference and version as one already
 * recorded, which the server otherwise refuses with 409.
 */
export function addSource(
  slug: string,
  input: SupplierSourceInput,
  file: File,
  headSha: string,
  confirmClash = false,
): Promise<SupplierSourceWrite> {
  const form = new FormData();

  form.append("expected_head", headSha);
  form.append("file", file);
  form.append("title", input.title);
  form.append("supplier", input.supplier);
  form.append("supplier_reference", input.supplier_reference);
  form.append("supplier_version", input.supplier_version);
  if (input.supplier_date) form.append("supplier_date", input.supplier_date);
  form.append("no_patient_data", input.no_patient_data ? "true" : "false");
  if (confirmClash) form.append("confirm_clash", "true");

  return api.upload<SupplierSourceWrite>(`${filePath(slug)}sources/`, form);
}

/** The original, exactly as recorded at the version the page opened. */
export function downloadSource(slug: string, sourceId: string, headSha: string): Promise<Blob> {
  return api.download(
    `${sourcePath(slug, sourceId)}original/?version=${encodeURIComponent(headSha)}`,
    SUPPLIER_DOCUMENT_TYPES,
  );
}

/**
 * The supplier's whole Word document, as Turva read it, at the version the
 * page opened. Only the file's team may have it, as for the original.
 */
export async function getSupplierDocument(
  slug: string,
  sourceId: string,
  headSha: string,
  signal?: AbortSignal,
): Promise<SupplierDocument> {
  const response = await api.get<unknown>(
    `${sourcePath(slug, sourceId)}document/?version=${encodeURIComponent(headSha)}`,
    signal,
  );
  if (!hasSupplierDocument(response)) {
    throw new Error("Turva sent the supplier's document in a form this page cannot show.");
  }
  return response.document;
}

/** A supplier's PDF at `headSha`: every page's size, each drawn by the server as a picture. */
export async function getSupplierPdf(
  slug: string,
  sourceId: string,
  headSha: string,
  signal?: AbortSignal,
): Promise<SupplierPdf> {
  const response = await api.get<unknown>(
    `${sourcePath(slug, sourceId)}document/pages/?version=${encodeURIComponent(headSha)}`,
    signal,
  );
  if (!hasSupplierPages(response)) {
    throw new Error("Turva sent the supplier's PDF in a form this page cannot show.");
  }
  return { pages: response.pages };
}

/** Whether a response lists a PDF's pages, each with a whole number and a size. */
function hasSupplierPages(value: unknown): value is { pages: SupplierPage[] } {
  if (typeof value !== "object" || value === null || !("pages" in value)) return false;
  const pages = value.pages;
  return (
    Array.isArray(pages) &&
    pages.every(
      (page: unknown) =>
        typeof page === "object" &&
        page !== null &&
        "number" in page &&
        Number.isInteger(page.number) &&
        "width" in page &&
        typeof page.width === "number" &&
        page.width > 0 &&
        "height" in page &&
        typeof page.height === "number" &&
        page.height > 0,
    )
  );
}

/** Where page `number` of the supplier's PDF is served, drawn as a PNG. */
export function supplierPageUrl(
  slug: string,
  sourceId: string,
  headSha: string,
  number: number,
): string {
  if (!Number.isInteger(number) || number < 1) throw new Error("Invalid page number.");
  return apiUrl(
    `${sourcePath(slug, sourceId)}document/pages/${number}/?version=${encodeURIComponent(headSha)}`,
  );
}

/** Whether a response carries a supplier document the frame can draw. */
function hasSupplierDocument(value: unknown): value is { document: SupplierDocument } {
  if (typeof value !== "object" || value === null || !("document" in value)) return false;
  const document = value.document;
  return (
    typeof document === "object" &&
    document !== null &&
    "blocks" in document &&
    Array.isArray(document.blocks) &&
    "walk_version" in document &&
    typeof document.walk_version === "number"
  );
}

/** Where picture `number` of the supplier's document is served, redrawn as a PNG. */
export function supplierPictureUrl(
  slug: string,
  sourceId: string,
  headSha: string,
  number: number,
): string {
  if (!Number.isInteger(number) || number < 1) throw new Error("Invalid picture number.");
  return apiUrl(
    `${sourcePath(slug, sourceId)}document/pictures/${number}/?version=${encodeURIComponent(headSha)}`,
  );
}

function extractionPath(slug: string, sourceId: string, extractionId: string): string {
  if (!/^EXT-[0-9]{3}$/.test(extractionId)) throw new Error("Invalid extraction identifier.");
  return `${sourcePath(slug, sourceId)}extractions/${extractionId}/`;
}

/**
 * What Turva reads from the supplier's original, with its own guess at
 * the column map or with `columnMap`. Saves nothing.
 */
export function previewExtraction(
  slug: string,
  sourceId: string,
  columnMap?: ColumnMap,
): Promise<ExtractionWrite> {
  return api.post<ExtractionWrite>(
    `${sourcePath(slug, sourceId)}extractions/preview/`,
    columnMap ? { column_map: columnMap } : {},
  );
}

/**
 * Records a reading with the confirmed column map. Only the map is sent:
 * the server reads the original again, so the rows recorded are always
 * Turva's own reading of the exact bytes.
 */
export function recordExtraction(
  slug: string,
  sourceId: string,
  columnMap: ColumnMap,
  headSha: string,
): Promise<ExtractionWrite> {
  return api.post<ExtractionWrite>(`${sourcePath(slug, sourceId)}extractions/`, {
    expected_head: headSha,
    column_map: columnMap,
  });
}

/**
 * Records one CSO decision about one item, at the version the page opened.
 * The server answers 409 when the file has moved on, so the caller keeps
 * the CSO's draft and says so.
 */
export function recordDecision(
  slug: string,
  sourceId: string,
  extractionId: string,
  input: DecisionInput,
  headSha: string,
): Promise<DecisionWrite> {
  return api.post<DecisionWrite>(`${extractionPath(slug, sourceId, extractionId)}decisions/`, {
    expected_head: headSha,
    ...input,
  });
}

/** One recorded reading, with every candidate and every unreadable item. */
export function getExtraction(
  slug: string,
  sourceId: string,
  extractionId: string,
  signal?: AbortSignal,
): Promise<ExtractionDetail> {
  return api.get<ExtractionDetail>(extractionPath(slug, sourceId, extractionId), signal);
}

/** No such file, hazard or mitigation, or one the person may not see. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
