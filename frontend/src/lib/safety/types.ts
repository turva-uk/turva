/**
 * Safety file types for the safety components.
 *
 * What Turva's API serves is defined once, in `@/api/types`, and only
 * re-exported here, so a component and a page can never disagree about
 * a field. A risk level only ever arrives, derived by the server from
 * severity and likelihood; no type a request sends carries one (TH-008).
 *
 * Below the re-exports are the types for features Turva's API does not
 * have yet: documents, the process, sign-off,
 * assignments and workshops. The components ported from Quill show
 * these, and their stories say so. Each is written in Turva's naming
 * (`slug`, `head_sha`, `organisation`) and may change when its route is
 * written.
 */

import type {
  Assessment,
  Hazard,
  Mitigation,
  ResponsiblePeople,
  SafetyFile,
  Standard,
} from "@/api/types";
import type { SaveEntry } from "@/components/markdown-editor/blocks";

export type {
  Assessment,
  Commit,
  DocumentNode,
  DocumentReading,
  Hazard,
  HazardDetail,
  NarrativeParts,
  HazardOptions,
  GiveMitigationInput,
  MemberChoice,
  MemberMitigation,
  Mitigation,
  MitigationDetail,
  MitigationGivenToMe,
  MitigationDelegation,
  TeamMemberStatus,
  DelegationAccess,
  MitigationOptions,
  RecordChanges,
  ResponsiblePeople,
  ResponsiblePerson,
  SafetyDocumentContent,
  SafetyDocumentDetail,
  SafetyDocumentSummary,
  ListedSafetyFile,
  UnavailableSafetyFile,
  SafetyFile,
  SafetyFileDetail,
  SupplierOriginal,
  SupplierSource,
  SupplierSourceDetail,
  SupplierSourceList,
  SupplierSourceWrite,
  TakeBackMitigationInput,
  SupplierBlock,
  SupplierBreak,
  SupplierCell,
  SupplierDocument,
  SupplierPage,
  SupplierPdf,
  PageBox,
  SupplierParagraph,
  SupplierPicture,
  SupplierRow,
  SupplierTable,
  SupplierText,
  ColumnMap,
  Extraction,
  ExtractionCandidate,
  ExtractionCounts,
  ExtractionDetail,
  ExtractionField,
  ExtractionSummary,
  ExtractionWrite,
  ItemLocation,
  UnreadableItem,
  UnreadableReason,
  Decision,
  DecisionEntry,
  DecisionWrite,
  ExtractionDecisions,
  ReviewStatus,
  SupplierReference,
} from "@/api/types";

export { EXTRACTION_FIELDS } from "@/api/types";

/** What the CSO enters about a supplier document. Turva computes the rest from the file. */
export interface SupplierSourceInput {
  title: string;
  supplier: string;
  supplier_reference: string;
  supplier_version: string;
  /** An ISO date, or empty when the document gives none. */
  supplier_date: string;
  /** The CSO confirms the document holds no patient data. Nothing uploads without it. */
  no_patient_data: boolean;
}

/** The file types a supplier document may be: a Word document or a PDF. */
export const SUPPLIER_DOCUMENT_TYPES = [
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/pdf",
] as const;

/* ------------------------------------------------------------------ */
/*  The values Turva's API accepts                                     */
/* ------------------------------------------------------------------ */

/**
 * A severity or likelihood on the 5 by 5 matrix. `hazard-options/`
 * serves the same five, with their labels.
 */
export type RiskScore = 1 | 2 | 3 | 4 | 5;

/** Where a hazard stands, as `hazard-options/` serves it. Never deleted, only closed. */
export type HazardStatus = "open" | "closed" | "transferred";

/** Where a mitigation stands, as `mitigation-options/` serves it. */
export type MitigationStatus = "proposed" | "implemented" | "verified" | "withdrawn";

/** The hierarchy of controls, strongest first, as `mitigation-options/` serves it. */
export type ControlType = "elimination" | "technical" | "warning" | "procedural";

/** Narrows a status Turva's API sends as a string. */
export function isHazardStatus(value: string): value is HazardStatus {
  return value === "open" || value === "closed" || value === "transferred";
}

/** Whether a response is the list of people a file may name as responsible. */
export function isResponsiblePeople(value: unknown): value is ResponsiblePeople {
  if (typeof value !== "object" || value === null) return false;
  if (!("people" in value) || !("head_sha" in value)) return false;
  if (typeof value.head_sha !== "string" || !Array.isArray(value.people)) return false;

  return value.people.every(
    (person: unknown) =>
      typeof person === "object" &&
      person !== null &&
      "name" in person &&
      "email" in person &&
      typeof person.name === "string" &&
      typeof person.email === "string" &&
      person.email !== "",
  );
}

/** Narrows a mitigation status Turva's API sends as a string. */
export function isMitigationStatus(value: string): value is MitigationStatus {
  return (
    value === "proposed" ||
    value === "implemented" ||
    value === "verified" ||
    value === "withdrawn"
  );
}

/** Narrows a control type Turva's API sends as a string. */
export function isControlType(value: string): value is ControlType {
  return (
    value === "elimination" ||
    value === "technical" ||
    value === "warning" ||
    value === "procedural"
  );
}

/* ------------------------------------------------------------------ */
/*  What a request sends                                               */
/* ------------------------------------------------------------------ */

/** A new safety file, as `POST safety-files/` takes it. */
export interface SafetyFileInput {
  name: string;
  standard: Standard;
  /** One of the creator's organisations, chosen, never typed. The server
   *  writes the name Turva records for it. */
  organisation_id: string;
  intended_use: string;
  /** The creator's CSO appointment in that organisation, as the form showed
   *  it, so the server refuses the file if it has changed since. */
  expected_appointment: string;
  /** Why the creator is the new file's accountable CSO, recorded with its
   *  clinical safety team in its first version. */
  reason: string;
}

/** A severity and likelihood. Never a risk level: the server derives it. */
export interface AssessmentInput {
  severity: RiskScore;
  likelihood: RiskScore;
}

/**
 * A hazard as a form edits it. There is no risk level here, and no way
 * to add one: `initial` and `residual` are `AssessmentInput`s.
 */
export interface HazardInput {
  title: string;
  status: HazardStatus;
  owner: string;
  cause: string;
  effect: string;
  harm: string;
  initial: AssessmentInput;
  /** Null while the hazard is open and its residual risk is not yet assessed (layout rule 14). */
  residual: AssessmentInput | null;
  justification: string;
  /**
   * The narrative's save, part by part, as a document's is: the parts left
   * alone by their id and hash, and the parts written. Left out, the
   * narrative stays exactly as stored. The server proves it before saving
   * (ADR 0014).
   */
  narrative?: SaveEntry[];
}

/**
 * One decision the CSO sends about one item of a reading. A promotion
 * carries the hazard in the CSO's own words, with their own scores; it never
 * carries the supplier's, or a risk level (TH-008, TH-010).
 */
export type DecisionInput =
  | { item: string; decision: "promoted"; new_hazard: HazardInput }
  | { item: string; decision: "linked"; hazards: string[] }
  | { item: string; decision: "excluded"; reason: string }
  | { item: string; decision: "revoked"; reason: string };

/** An opened form may have unchosen scores; these are never a valid write input. */
export type AssessmentDraft = { severity: RiskScore | null; likelihood: RiskScore | null };
export type HazardDraft = Omit<HazardInput, "initial" | "residual" | "narrative"> & {
  initial: AssessmentDraft;
  residual: AssessmentDraft;
  /**
   * The narrative as stored, shown when Turva cannot open it for editing.
   * Never sent: a save sends the narrative's parts instead.
   */
  body: string;
};

/** A mitigation as a form edits it. */
export interface MitigationInput {
  title: string;
  status: MitigationStatus;
  owner: string;
  control_type: ControlType;
  hazards: string[];
  evidence: string;
  /** The narrative's save, part by part, as a hazard's is. Left out, it stays as stored. */
  narrative?: SaveEntry[];
}

/**
 * A mitigation as a form holds it before it is complete: the control type
 * may not be chosen yet. Nothing assumes one for the officer.
 */
export interface MitigationDraft extends Omit<MitigationInput, "control_type" | "narrative"> {
  control_type: ControlType | null;
  /** The narrative as stored, shown when Turva cannot open it for editing. Never sent. */
  body: string;
}

/** What a hazard write hands back: the hazard, and the version it made. */
export interface HazardWrite {
  hazard: Hazard;
  head_sha: string;
}

/** What a mitigation write hands back. */
export interface MitigationWrite {
  mitigation: Mitigation;
  head_sha: string;
}

/* ------------------------------------------------------------------ */
/*  Not yet in Turva's API                                             */
/* ------------------------------------------------------------------ */

/** Where a file stands, read from its sign-off tags. Not yet in Turva's API. */
export type SafetyFileStatus = "draft" | "approved" | "accepted";

export function isSafetyFileStatus(value: unknown): value is SafetyFileStatus {
  return value === "draft" || value === "approved" || value === "accepted";
}

/** One prose document the file holds. Not yet in Turva's API. */
export interface DocumentRef {
  path: string;
  title: string;
}

/** One prose document and the version it was read at. Not yet in Turva's API. */
export interface SafetyDocument {
  path: string;
  text: string;
  head_sha: string | null;
}

/** Where an extracted hazard came from. Not yet in Turva's API. */
export interface HazardSource {
  document: string;
  row: string;
  supplier_id: string | null;
}

/** A supplier's document kept in the file. Not yet in Turva's API. */
export interface SafetySource {
  name: string;
  path: string;
}

/** A safety post in the file's organisation, and who holds it. Not yet in Turva's API. */
export interface Post {
  kind: string;
  title: string;
  holder_id: string | null;
  holder_name: string | null;
  registrations: string[];
  /** Always false: Turva checks no professional register. */
  registration_verified: boolean;
}

/** One step of the template's process, worked out from the file. Not yet in Turva's API. */
export interface ProcessStep {
  id: string;
  title: string;
  /** The guide page in the file, such as `docs/guide/control-the-risks.md` */
  guide: string;
  /** The requirements the guide page quotes */
  cites: string[];
  done: boolean;
  /** What is still outstanding, in words; empty when done */
  reasons: string[];
}

/** Where the file stands in its template's process. Not yet in Turva's API. */
export interface SafetyProcess {
  steps: ProcessStep[];
  /** The first step not done, or null when every step is */
  next_step: string | null;
}

/** Who may sign the file now. Not yet in Turva's API, which would check it all again. */
export interface SignOffs {
  can_approve: boolean;
  can_accept: boolean;
  two_factor_enabled: boolean;
  /** Every sign-off tag, such as `approved/2026-11-07` */
  tags: string[];
  /** Open hazards whose residual risk is not yet assessed. Sign-off is refused while any is named. */
  unassessed_residual: string[];
}

/** One mitigation out with somebody, for the officer's view. Not yet in Turva's API. */
export interface Assignment {
  id: string;
  mitigation_id: string;
  mitigation_title: string;
  assignee_id: string;
  assignee_name: string;
  assigned_by_name: string;
  assigned_at: string;
}

/** A member of the file's organisation a mitigation can go to. Not yet in Turva's API. */
export interface Member {
  id: string;
  name: string;
}

/** One mitigation the signed-in person has been asked to evidence. Not yet in Turva's API. */
export interface MyAssignment {
  id: string;
  slug: string;
  file_name: string;
  organisation: string;
  assigned_by_name: string;
  assigned_at: string;
  mitigation: Mitigation;
  head_sha: string | null;
}

/** A member supplies implementation evidence; verification remains a CSO decision. Not yet in Turva's API. */
export type AssigneeStatus = "proposed" | "implemented";

/** A hazard workshop, as a form would send it. Not yet in Turva's API. */
export interface WorkshopInput {
  held_on: string;
  attendees: string[];
  hazards: string[];
  notes: string;
}

/**
 * What the components ahead of the API read about a file, beside what
 * `SafetyFileDetail` already carries. Not yet in Turva's API.
 */
export interface SafetyFileExtras {
  safety_file: SafetyFile;
  status: SafetyFileStatus;
  documents: DocumentRef[];
  posts: Post[];
  process: SafetyProcess | null;
  sign_offs: SignOffs | null;
  assignments: Assignment[];
  members: Member[];
}

/** An assessment as the preview serves it, before anything is saved. */
export type AssessmentPreview = Assessment;
