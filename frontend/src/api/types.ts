/**
 * Types mirroring the API's responses.
 *
 * Field names are snake_case, matching the API exactly. The frontend this
 * replaced transformed every payload to camelCase with lodash on the way in
 * and back on the way out, which cost a dependency, a pair of recursive
 * transforms, and a class of bug where a field silently failed to round-trip.
 * Reading `hazard.risk_level` in a component is a small price for payloads
 * that are identical on both sides of the wire and greppable across the whole
 * repository.
 */

import type { OpenedBlock, SaveEntry } from "@/components/markdown-editor/blocks";

export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  organisation: string;
  job_role: string;
  professional_regulator: string;
  registration_number: string;
  professional_registration: string;
  /** Whether a human checked this against the regulator's public register.
   *  Turva never sets it automatically, and the interface must not imply it
   *  did. See TH-009. */
  registration_verified: boolean;
  is_cso: boolean;
  cso_declared_at: string | null;
  is_verified: boolean;
  is_staff: boolean;
  /** Whether the person holds a current CSO appointment in an organisation,
   *  which creating a safety file needs. Read when the session loads, so it
   *  can be out of date: the server checks again when a file is created. */
  can_create_safety_file: boolean;
  /** Whether the person is the operator, who adds organisations. Read when
   *  the session loads, so it can be out of date: the server checks again
   *  on every action. */
  can_add_organisations: boolean;
}

export interface Session {
  authenticated: boolean;
  user: User | null;
  /** How the deployment draws the page, from `GET auth/session/` only.
   *  Read with `riskColourSetFrom`, which checks it. */
  display?: { risk_colours?: unknown };
}

export interface RegistrationInput {
  email: string;
  first_name: string;
  last_name: string;
  organisation: string;
  password: string;
}

export interface SafetyFile {
  id: string;
  slug: string;
  name: string;
  standard: string;
  standard_display: string;
  organisation: string;
  owner_name: string;
  visibility: "public" | "private";
  /**
   * Whether the file is under a non-disclosure agreement (ADR 0011), read
   * from Git. While it is, the file is private whatever its visibility says.
   * Null when the repository could not be read.
   */
  under_nda?: boolean | null;
  url: string;
  exists_on_disk: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * A safety file listed as unavailable: its team cannot be read from Git, so
 * nobody's access to it can be checked, and it cannot be opened. Shown only
 * to current CSOs in the organisation its last committed team names, with
 * no more than the organisation's page shows about it.
 */
export interface UnavailableSafetyFile {
  slug: string;
  name: string;
  organisation: string;
  unavailable: true;
}

/** One row of the safety files list: a file to open, or one that is unavailable. */
export type ListedSafetyFile = SafetyFile | UnavailableSafetyFile;

/** Severity and likelihood, with risk level **derived** from them by the
 *  storage layer. The client never sends a risk level and cannot set one. */
export interface Assessment {
  severity: number;
  likelihood: number;
  risk_level: number;
  risk_label: string;
}

export interface Hazard {
  id: string;
  title: string;
  status: string;
  owner: string;
  created: string;
  updated: string;
  initial: Assessment;
  /** Null until the CSO has assessed the risk left after the mitigations (layout rule 14). */
  residual: Assessment | null;
  cause: string;
  effect: string;
  harm: string;
  justification: string;
  mitigations: string[];
  requires_elimination: boolean;
  /** The supplier items this hazard came from; absent before a file holds supplier sources. */
  source?: SupplierReference[];
  body: string;
}

/** A hazard's link to the supplier item it was promoted, linked or transcribed from. */
export interface SupplierReference {
  /** Such as `SRC-001/EXT-001/C-001`: the source, its reading and the item */
  ref: string;
  /** The supplier's own reference for the row, such as `H-01`; empty when it had none */
  supplier_id: string;
}

export interface Mitigation {
  id: string;
  title: string;
  status: string;
  owner: string;
  created: string;
  updated: string;
  control_type: string;
  evidence: string;
  hazards: string[];
  body: string;
}

/** One entry in the audit trail: the record a regulator or a court would
 *  examine. The author is never a service account. */
export interface Commit {
  short_sha: string;
  subject: string;
  author_name: string;
  author_email: string;
  committed_at: string;
}

export interface SafetyFileDetail {
  can_manage_team?: boolean;
  team?: FileTeam | null;
  safety_file: SafetyFile;
  can_edit: boolean;
  repository_missing: boolean;
  /** The controlled, read-only safety documents. Absent when the repository is missing. */
  documents?: SafetyDocumentListing[];
  /** Present only when the repository is missing from disk. */
  repository_path?: string;
  hazards?: Hazard[];
  mitigations?: Mitigation[];
  /**
   * Hazard IDs still open at a residual risk level requiring elimination,
   * or with no residual assessment yet, which counts as the worst risk.
   */
  blocking?: string[];
  /** Open hazard IDs whose residual risk is not yet assessed. Each blocks go-live and sign-off. */
  unassessed_residual?: string[];
  history?: Commit[];
  /**
   * How many supplier documents the file holds, or null when one cannot be
   * read. Never 0 for an unreadable record.
   */
  source_count?: number | null;
  problems?: string[];
  head_sha?: string;
}

export interface OrganisationMember {
  id: string;
  user_id: string;
  name: string;
  email: string;
  active: boolean;
  is_administrator: boolean;
  is_cso: boolean;
  eligible_cso: boolean;
  appointment_id: string | null;
  profile_declared: boolean;
  revision: number;
}

/** A standard a safety file is kept under, as Turva's API names it. */
export type Standard = "DCB0160" | "DCB0129";

/** An organisation the signed-in person is an active member of. */
export interface MemberOrganisation {
  id: string;
  name: string;
  /** The standards it works to, in Turva's order. Its members see their guides. */
  standards: Standard[];
  /** Whether its first administrator has joined. */
  activated: boolean;
  membership: OrganisationMember;
}

/** The operator's view of an organisation's latest administrator invitation. */
export interface AdministratorInvitation {
  id: string;
  email: string;
  created_at: string;
  expires_at: string;
  /** "withdrawn" once the operator withdrew it or sent a new one. */
  state: "outstanding" | "expired" | "withdrawn";
}

/** An organisation not activated yet, which only the operator sees. */
export interface NotActivatedOrganisation {
  id: string;
  name: string;
  activated: false;
  /** The operator is never a member of an organisation they added. */
  membership: null;
  administrator_invitation: AdministratorInvitation | null;
}

/** A row of the organisations list: a membership, or, for the operator, an
 *  organisation not activated yet. */
export type OrganisationSummary =
  MemberOrganisation | (NotActivatedOrganisation & { standards: Standard[] });

/** Whether a row of the organisations list is one of the person's own memberships. */
export function isMemberOrganisation(
  organisation: OrganisationSummary,
): organisation is MemberOrganisation {
  return organisation.membership !== null;
}

export interface OrganisationInvitation {
  id: string;
  email: string;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
}

/** What an invitation is for, read before anyone accepts it. */
export interface InvitationPreview {
  organisation_name: string;
  inviter_name: string;
  /** The address invited, in lower case. */
  email: string;
  expires_at: string;
  /** Whether accepting makes the person the organisation's first administrator. */
  as_administrator: boolean;
}

/** An open invitation to the signed-in person's confirmed email address. */
export interface WaitingInvitation {
  id: string;
  organisation_name: string;
  inviter_name: string;
  expires_at: string;
}

export interface OrganisationDetail extends MemberOrganisation {
  members: OrganisationMember[];
  invitations?: OrganisationInvitation[];
  /** The adopted files, the most recently updated first */
  files?: AdoptedSafetyFile[];
  events?: OrganisationEvent[];
}

/** A safety file adopted into an organisation, as its administrators see it */
export interface AdoptedSafetyFile {
  slug: string;
  name: string;
  /** When the file's Git history last changed; null when it cannot be read */
  last_updated: string | null;
}

/** One entry in an organisation's administration history */
export interface OrganisationEvent {
  action: string;
  /** Who or what the event was about, as stored: an email address */
  subject: string;
  /** The subject's name, when they are a member of this organisation */
  subject_name: string | null;
  created_at: string;
  actor__email: string;
  /** The name of the person who acted */
  actor_name: string | null;
}

export interface TeamPerson {
  user_id: string;
  membership_id: string;
  appointment_id: string;
  name: string;
  email: string;
}

/**
 * A mitigation member as the team record holds them (ADR 0015). Which
 * mitigations they were delegated is a separate record (ADR 0016).
 */
export interface TeamMemberRecord {
  user_id: string;
  membership_id: string;
  tenure_id: string;
  name: string;
  email: string;
}

export interface FileTeam {
  organisation_id: string;
  organisation_name: string;
  accountable: TeamPerson;
  collaborators: TeamPerson[];
  members: TeamMemberRecord[];
  reason: string;
}

/** A mitigation member on the team page, and whether their grant still gives access. */
export interface TeamMemberStatus {
  membership_id: string;
  name: string;
  email: string;
  mitigations: string[];
  current: boolean;
}

export interface FileTeamDetail {
  file_name: string;
  slug: string;
  team: FileTeam | null;
  head_sha: string;
  can_manage: boolean;
  choices: { id: string; name: string; csos: OrganisationMember[] }[];
  /** The file's mitigation members. */
  members: TeamMemberStatus[];
  /** Whether the reader may take a mitigation back: a CSO on the team or an administrator. */
  can_take_back: boolean;
}

/** The safety file settings page: the NDA setting (ADR 0011). */
export interface SafetyFileSettings {
  file_name: string;
  slug: string;
  /** Only a file with a team may be marked as under an NDA */
  has_team: boolean;
  /** Whether the file is under a non-disclosure agreement */
  under_nda: boolean;
  /** Whether this person may change that: a CSO named on the file's team */
  can_set_nda: boolean;
  head_sha: string;
}

export interface HazardDetail {
  safety_file: SafetyFile;
  can_edit: boolean;
  hazard: Hazard;
  /**
   * The responsible person's name, when an account with the hazard's
   * `owner` address may edit this file; otherwise null, and the address
   * stands alone.
   */
  owner_name?: string | null;
  mitigations: Mitigation[];
  history: Commit[];
  problems: string[];
  head_sha: string;
  /**
   * The narrative's parts, for the editor, read at `head_sha`. Sent only to
   * somebody who may edit; null for a reader.
   */
  narrative: NarrativeParts | null;
  /**
   * The narrative as the page draws it, read by the same reader its save is
   * proven with. Sent to everyone who may read the hazard.
   */
  narrative_reading: DocumentReading;
  /**
   * Who changed the hazard after the version given as `?since=`, for
   * somebody who may edit. Null without `since`, and for a reader.
   */
  changed_since: RecordChanges | null;
}

/** A hazard's or mitigation's narrative, opened for an editor part by part. */
export interface NarrativeParts {
  /** The parts, or null when Turva cannot open the narrative for editing */
  blocks: OpenedBlock[] | null;
  /** Why the narrative cannot be edited, when `blocks` is null; otherwise null */
  unavailable: string | null;
  /**
   * Whether the safety file's own site shows underline and strikethrough,
   * so the editor may make them. Always sent; absent reads as false.
   */
  marks?: boolean;
  /**
   * Whether the safety file's own site draws a callout, such as
   * `!!! note`, as a box. Where it does not, `!!! note` is the words typed.
   * Always sent; absent reads as true, as for an older file.
   */
  callouts?: boolean;
}

/** Somebody a hazard or mitigation may name as responsible (#330). */
export interface ResponsiblePerson {
  /** The account's current name, empty when it has none */
  name: string;
  /** The account's address, which the record stores */
  email: string;
}

/** What `safety-files/<slug>/responsible-people/` serves: the file's live team. */
export interface ResponsiblePeople {
  people: ResponsiblePerson[];
  head_sha: string;
}

export interface HazardOptions {
  severity: { value: string; label: string }[];
  likelihood: { value: string; label: string }[];
  statuses: string[];
}

/**
 * What a delegation gives now (ADR 0016): `active`; `removed` by a CSO or
 * an administrator; `left`, removed when the person was removed from the
 * organisation, or giving no access because they left; or `promoted`,
 * removed because they were named a CSO on the file, who reaches every
 * mitigation anyway.
 */
export type DelegationAccess = "active" | "removed" | "left" | "promoted";

/** One delegation of a mitigation to a member, as its page shows it (ADR 0016). */
export interface MitigationDelegation {
  /** The delegation's own ID in the file. */
  id: string;
  /** The membership it was delegated to, which removing access names. */
  membership_id: string;
  name: string;
  email: string;
  /** What the member was asked to do. */
  ask: string;
  access: DelegationAccess;
}

/** An active member of the file's organisation who could be given a mitigation. */
export interface MemberChoice {
  membership_id: string;
  name: string;
  email: string;
}

/** What giving a mitigation sends. `expected_head` is the version the CSO opened. */
export interface GiveMitigationInput {
  membership_id: string;
  reason: string;
  expected_head: string;
}

/** Why a workshop was held: what brings hazard identification round again. */
export type WorkshopReason =
  "first_deployment" | "change_or_upgrade" | "after_an_incident" | "regular_review" | "other";

/** One workshop as a safety file records it (ADR 0019): the dates, its details, and who recorded it. */
export interface WorkshopEntry {
  /** Its place in the order recorded, from 1, which never changes. Its page's address uses it. */
  number: number;
  /** The day it was held, as YYYY-MM-DD. */
  held_on: string;
  /** The day the next workshop is due by, as YYYY-MM-DD, or null when none was given. */
  next_due_by: string | null;
  title: string | null;
  reason: WorkshopReason | null;
  /** The reason in words, given only when `reason` is "other". */
  reason_other: string | null;
  /** Who attended, by name. */
  attendees: string[];
  /** Whether minutes have been written for it. */
  has_minutes: boolean;
  recorded_by_name: string;
  recorded_at: string;
}

/** A safety file's workshops, and whether the reader may record one. */
export interface WorkshopRecord {
  /** The latest recorded entry, which is the one that counts, or null when none is. */
  latest: WorkshopEntry | null;
  /** Every workshop recorded, oldest first. */
  workshops: WorkshopEntry[];
  /** Only the file's accountable CSO, or a file's owner without a team, may record one. */
  can_record: boolean;
  /** The organisation members' names the attendee field offers. Empty unless `can_record`. */
  attendee_names: string[];
  /** The parts a new workshop's minutes open on, for the record page. Null unless `can_record`. */
  new_minutes: NarrativeParts | null;
  head_sha: string;
}

/** What recording a workshop sends. The details are optional, so null or empty leaves them out. */
export interface RecordWorkshopInput {
  held_on: string;
  next_due_by: string | null;
  title: string | null;
  reason: WorkshopReason | null;
  reason_other: string | null;
  attendees: string[];
  /** The minutes, part by part, as a document's save sends them. Left out, none are written. */
  minutes?: SaveEntry[];
  expected_head: string;
}

/** One workshop and its minutes, and whether the reader may write them. */
export interface WorkshopMinutes {
  /** The file the workshop belongs to, for the page's trail. */
  safety_file: { name: string; slug: string };
  workshop: WorkshopEntry;
  /** The minutes as the page draws them, or null when none have been written. */
  reading: DocumentReading | null;
  /** The minutes' parts for the editor, sent only to someone who may write them. */
  editing: NarrativeParts | null;
  /** Anyone who may edit the file's documents may write the minutes. */
  can_edit: boolean;
  head_sha: string;
}

/** What saving a workshop's minutes sends: its parts, as a document's save does. */
export type SaveWorkshopMinutesInput = SafetyDocumentSave;

/** What taking a mitigation back sends. */
export interface TakeBackMitigationInput {
  reason: string;
  expected_head: string;
}

/**
 * Where a member's evidence submission stands (ADR 0018): `waiting` for a
 * CSO's decision, `verified` or `returned` by one, or `replaced` by a later
 * submission from the same member before anyone decided it.
 */
export type EvidenceStanding = "waiting" | "verified" | "returned" | "replaced";

/** One evidence submission on a mitigation, newest first in every list. */
export interface EvidenceSubmission {
  id: string;
  /** Who sent it, as the delegation recorded them. */
  name: string;
  email: string;
  /** What they wrote, exactly as typed. */
  statement: string;
  /** One-line references, as typed: plain text, never links. */
  references: string[];
  submitted_at: string;
  standing: EvidenceStanding;
  /** The CSO who verified or returned it, or null while it waits. */
  decided_by: string | null;
  decided_at: string | null;
  /** Why it was returned; otherwise empty. */
  reason: string;
  /** Whether the delegation it was sent under still gives access. */
  sender_has_access: boolean;
  /** Whether the reader may verify or return it now. */
  can_decide: boolean;
}

/** What sending evidence sends. `expected_head` is the version the member opened. */
export interface SubmitEvidenceInput {
  statement: string;
  references: string[];
  expected_head: string;
}

/** What verifying a submission sends. */
export interface VerifyEvidenceInput {
  expected_head: string;
}

/** What returning a submission sends. The reason is required. */
export interface ReturnEvidenceInput {
  reason: string;
  expected_head: string;
}

/** A member's read of one mitigation they were given: nothing else of the file. */
export interface MemberMitigation {
  safety_file: { name: string; slug: string };
  mitigation: Mitigation;
  /** What the CSO asked this member to do, from their own delegation; may be empty. */
  ask: string;
  /** Every submission on it, from every member working on it. */
  submissions: EvidenceSubmission[];
  head_sha: string;
}

/** What an inbox row asks its person to do. A later task adds its own. */
export type InboxAsk =
  | "verify_evidence"
  | "evidence_returned"
  | "give_evidence"
  | "waiting_for_cso"
  | "give_evidence_again"
  | "evidence_verified"
  | "access_removed";

/** One row of the inbox, as `GET /inbox/items/` sends it, newest first. */
export interface InboxItem {
  ask: InboxAsk;
  /** Which page the row opens: the mitigation's, for a CSO, or the member's own. */
  opens: "mitigation" | "member";
  slug: string;
  file_name: string;
  mitigation_id: string;
  title: string;
  /** Who the row came from: the member who sent the evidence, or the CSO who delegated or decided it. */
  sent_from: string;
  /** When the row's latest event happened: delegated, sent, replaced, returned or verified. */
  at: string;
  /** Whether it still waits on the person: a task not done, or news not yet opened. */
  to_do: boolean;
}

export interface MitigationDetail {
  safety_file: SafetyFile;
  can_edit: boolean;
  /** Whether the reader is a CSO on the team, who may give this mitigation. */
  can_give: boolean;
  /** Every delegation of it, removed ones included, newest first. */
  delegations: MitigationDelegation[];
  /** Who could be given it, for a reader who may give it; otherwise empty. */
  member_choices: MemberChoice[];
  /** Every evidence submission on it, newest first. */
  submissions: EvidenceSubmission[];
  mitigation: Mitigation;
  /**
   * The responsible person's name: the account's, as for `HazardDetail`, or
   * else the one this mitigation's own history records with the `owner`
   * address. Null when neither gives one.
   */
  owner_name?: string | null;
  hazards: Hazard[];
  history: Commit[];
  problems: string[];
  head_sha: string;
  /** The narrative's parts, as for `HazardDetail` */
  narrative: NarrativeParts | null;
  /** The narrative as the page draws it, as for `HazardDetail` */
  narrative_reading: DocumentReading;
  /** Who changed the mitigation after `?since=`, as for `HazardDetail` */
  changed_since: RecordChanges | null;
}

export interface MitigationOptions {
  statuses: string[];
  control_types: string[];
}

export interface SafetyDocumentSummary {
  key: string;
  title: string;
}

/** A document in its file's list, with what its own page says about its saves. */
export interface SafetyDocumentListing extends SafetyDocumentSummary {
  /** How many saved changes it has had, not an approval. Null when it cannot be read. */
  version: number | null;
  /** The latest saved change to it. */
  last_changed: Commit | null;
}

/**
 * An allowlisted document tree built by the API from committed Markdown. The
 * browser renders it as React elements; it never inserts source as HTML.
 */
export type DocumentNode =
  | { type: "text"; text: string }
  | {
      type: "element";
      tag: string;
      attrs?: {
        id?: string;
        start?: number;
        colspan?: number;
        rowspan?: number;
        align?: string;
      };
      children?: DocumentNode[];
    }
  | {
      type: "admonition";
      kind: string;
      title: string;
      /** The title uses the same sanitised tree and omission accounting as the body. */
      title_nodes?: DocumentNode[];
      collapsible: boolean;
      open?: boolean;
      children: DocumentNode[];
    }
  | { type: "anchor"; fragment: string; children: DocumentNode[] }
  | { type: "external"; href: string; children: DocumentNode[] }
  | { type: "document"; document: string; fragment?: string; children: DocumentNode[] }
  | { type: "reference"; text: string }
  | { type: "unsupported"; description: string };

/**
 * Saved Markdown as Turva's server reads it: the nodes a page draws, or why
 * they cannot be drawn. A document and a narrative are both sent this way.
 */
export interface DocumentReading {
  available: boolean;
  reason?: string;
  message?: string;
  /** Exact bounded committed Markdown, only when the formatted view is refused.
   *  Render as text, never HTML, and only for unsupported-formatting. */
  source?: string;
  blocks: DocumentNode[];
  /** How many items in the source are not displayed. */
  unsupported: number;
}

export interface SafetyDocumentContent extends DocumentReading {
  key: string;
  title: string;
  path: string;
  /** The full commit the document was read at. */
  source_commit: string;
  /**
   * Whether the safety file's own site shows underline and strikethrough,
   * so the editor may make them. Always sent; absent reads as false.
   */
  marks?: boolean;
  /**
   * Whether the safety file's own site draws a callout, such as
   * `!!! note`, as a box. Where it does not, `!!! note` is the words typed.
   * Always sent; absent reads as true, as for an older file.
   */
  callouts?: boolean;
  /** How many saved changes this document has had, not an approval. Null when
   *  the document cannot be read. */
  version: number | null;
}

export interface SafetyDocumentDetail {
  safety_file: SafetyFile;
  documents: SafetyDocumentSummary[];
  document: SafetyDocumentContent;
  /** The first saved change to this document, when it was created. */
  first_saved: Commit | null;
  /** The latest saved change to this document. */
  last_changed: Commit | null;
  head_sha: string;
  /** Whether the signed-in person may edit the safety file */
  can_edit: boolean;
  /**
   * The document's parts, for the editor, read at `head_sha`. Sent only to
   * somebody who may edit, and null when the document cannot be edited.
   */
  blocks: OpenedBlock[] | null;
  /** Why the document cannot be edited, for somebody who may edit; otherwise null */
  editing_unavailable: string | null;
  /**
   * Who changed the document after the version given as `?since=`, for
   * somebody who may edit. Null without `since`, and for a reader.
   */
  changed_since: SafetyDocumentChanges | null;
}

/** The saves after the version an editor opened, and who last changed each part. */
/** A save made after a version was opened, as `changed_since` names it. */
export interface SavedChange extends Commit {
  /** Whether the person asking made it themselves, such as in another tab */
  by_you: boolean;
}

export interface SafetyDocumentChanges {
  /** The saves that changed the document after it was opened, oldest first */
  commits: SavedChange[];
  /**
   * For each of the latest version's blocks, the index in `commits` of the
   * save that last changed it, or null where it is as opened. Null when
   * Turva cannot say, and `unavailable` says why.
   */
  blocks: (number | null)[] | null;
  /** Each opened block no longer in the latest version, and the save that removed it */
  deleted: { id: number; commit: number }[] | null;
  /** Why `blocks` and `deleted` are null, or null */
  unavailable: string | null;
}

/**
 * The saves after the version an editor opened a hazard or mitigation at,
 * and who last changed each narrative part, as for a document, and each field.
 */
export interface RecordChanges extends SafetyDocumentChanges {
  /**
   * For each form field whose value differs from the opened version, the
   * index in `commits` of the save that last changed it. Null when Turva
   * cannot say, and `unavailable` says why.
   */
  fields: Record<string, number> | null;
}

/** A save of a document's parts, checked against the version that was opened. */
export interface SafetyDocumentSave {
  /** The full commit the editor opened, never a fresher one */
  expected_head: string;
  /** Each part in order: kept by its id, or written anew */
  entries: SaveEntry[];
}

/** What Turva computed from a supplier document's bytes. Never the bytes. */
export interface SupplierOriginal {
  media_type: string;
  size_bytes: number;
  sha256: string;
  supplied_filename: string;
}

/** One supplier document recorded in a safety file, as `source.yaml` holds it. */
export interface SupplierSource {
  id: string;
  status: "active" | "superseded" | "withdrawn";
  title: string;
  supplier: string;
  /** What the document says about itself, not verified by Turva. */
  supplier_reference: string;
  supplier_version: string;
  supplier_date: string | null;
  original: SupplierOriginal;
  supersedes: string | null;
  superseded_by: string | null;
  withdrawn_reason: string;
  /** Whether the safety file holds the document whole, matching its checksum. Absent after an upload. */
  original_available: boolean | null;
}

export interface SupplierSourceList {
  safety_file: SafetyFile;
  can_edit: boolean;
  /** Whether an upload would be accepted: a file without a team refuses it. */
  can_upload: boolean;
  sources: SupplierSource[];
  head_sha: string;
}

export interface SupplierSourceDetail {
  safety_file: SafetyFile;
  can_edit: boolean;
  source: SupplierSource;
  /** Newest first: the last entry is the upload. */
  history: Commit[];
  /** Every reading of the document, oldest first, by its counts. */
  extractions: ExtractionSummary[];
  /** Where review of the latest reading stands */
  review: ReviewStatus;
  head_sha: string;
}

export interface SupplierSourceWrite {
  source: SupplierSource;
  head_sha: string;
}

/** The fields a column of a supplier's table can feed, in the specification's order. */
export const EXTRACTION_FIELDS = [
  "supplier_id",
  "title",
  "cause",
  "effect",
  "harm",
  "controls",
  "severity",
  "likelihood",
] as const;

export type ExtractionField = (typeof EXTRACTION_FIELDS)[number];

/** Which column, from 0, feeds which field; null for none. */
export type ColumnMap = Record<ExtractionField, number | null>;

/** Where in the supplier's document an item was read, each counted from 1. */
export interface ItemLocation {
  page?: number;
  table?: number;
  row?: number;
}

/**
 * One row read from the supplier's table: a proposal, not a reading.
 * Every field is a copy of a cell, never rewritten. The supplier's scores
 * are kept only when a cell held exactly 1 to 5.
 */
export interface ExtractionCandidate {
  id: string;
  location: ItemLocation;
  /** Every cell of the row, verbatim, in the table's column order */
  cells: string[];
  supplier_id: string;
  title: string;
  cause: string;
  effect: string;
  harm: string;
  controls: string;
  supplier_assessment: { severity: number | null; likelihood: number | null };
  /** What Turva could not take from the row, such as a score that is not 1 to 5 */
  problems: string[];
  /** Where the row sits on its PDF page, when the reader recorded it */
  box?: PageBox;
}

/**
 * Where a row or table sits on its PDF page: left, top, right and bottom,
 * each a fraction of the page as it is shown, from its top left corner.
 */
export type PageBox = [number, number, number, number];

/** Why Turva could not read an item, as the storage layer records it. */
export type UnreadableReason =
  "merged_cells" | "image_only" | "no_text_layer" | "unsupported_construct" | "outside_table";

/** Content Turva could not read, kept so it is never passed over. */
export interface UnreadableItem {
  id: string;
  location: ItemLocation;
  reason: UnreadableReason;
  /** What text Turva could see, verbatim; empty when there was none */
  excerpt: string;
  /** Where the row sits on its PDF page, when the reader recorded it */
  box?: PageBox;
}

/** The counts that prove every row is accounted for: rows seen = candidates + unreadable. */
export interface ExtractionCounts {
  rows_seen: number;
  candidates: number;
  unreadable: number;
}

/** A stretch of the supplier's text with one formatting. */
export interface SupplierText {
  text: string;
  bold: boolean;
  italic: boolean;
}

/** A picture in its place, fetched on its own and redrawn by the server. */
export interface SupplierPicture {
  picture: number;
  /** Its size on the page, in pixels, when the document gives one */
  width: number | null;
  height: number | null;
}

export interface SupplierParagraph {
  kind: "paragraph";
  pieces: (SupplierText | SupplierPicture)[];
  /** The supplier's heading level, drawn as styled text, never as a page heading */
  heading: number | null;
  list_level: number | null;
}

export interface SupplierCell {
  paragraphs: SupplierParagraph[];
  span: number;
  /** The lower part of a cell merged downwards: drawn empty */
  continues_above: boolean;
  /** False for a cell Turva's reader never sees, such as one in a content control */
  read: boolean;
}

export interface SupplierRow {
  /** The row's place among the rows Turva's reader sees, from 0 for the heading row */
  index: number | null;
  cells: SupplierCell[];
}

export interface SupplierTable {
  kind: "table";
  /** Turva's reader's table number, or null for a table it never sees */
  number: number | null;
  rows: SupplierRow[];
}

export interface SupplierBreak {
  kind: "break";
}

export type SupplierBlock = SupplierParagraph | SupplierTable | SupplierBreak;

/** A supplier's whole Word document, as Turva read it, for the reading pages. */
export interface SupplierDocument {
  walk_version: number;
  blocks: SupplierBlock[];
}

/** One page of a supplier's PDF, its size as it is shown, in points. */
export interface SupplierPage {
  number: number;
  width: number;
  height: number;
}

/** A supplier's PDF, for the reading pages: every page, each drawn as a picture by the server. */
export interface SupplierPdf {
  pages: SupplierPage[];
}

/** One reading of a supplier's document, as `extractions/EXT-00N.yaml` holds it. */
export interface Extraction {
  id: string;
  source: string;
  source_sha256: string;
  extractor: { name: string; version: number };
  table: { headers: string[]; locator: Record<string, unknown> };
  column_map: ColumnMap;
  counts: ExtractionCounts;
  candidates: ExtractionCandidate[];
  unreadable: UnreadableItem[];
}

/** A reading as listed: who read it how, and its counts, without its rows. */
export type ExtractionSummary = Pick<Extraction, "id" | "extractor" | "column_map" | "counts">;

export interface ExtractionDetail {
  safety_file: SafetyFile;
  can_edit: boolean;
  source: SupplierSource;
  extraction: Extraction;
  decisions: ExtractionDecisions;
  /** Where review of the source's latest reading stands, which may not be this one */
  review: ReviewStatus;
  head_sha: string;
}

/** What a CSO decides about one item of a reading. */
export type Decision = "promoted" | "linked" | "excluded" | "acknowledged" | "revoked";

/** One decision, as `reviews/EXT-00N.yaml` holds it. Its commit's author is the decider. */
export interface DecisionEntry {
  item: string;
  decision: Decision;
  /**
   * The one hazard a promotion created or a link named, in an entry written
   * before layout rule 15. A newer entry names them in `hazards`.
   */
  hazard?: string;
  /**
   * The hazards a promotion created or a link names, one or more, for either
   * kind of item; or, in an acknowledgement written before layout rule 15,
   * the hazards transcribed by hand from an unreadable item.
   */
  hazards?: string[];
  reason?: string;
  /** The version the CSO decided at */
  opened_version: string;
}

export interface ExtractionDecisions {
  /** Every decision, oldest first */
  entries: DecisionEntry[];
  /** Each decided item's standing decision; an item missing here is outstanding */
  standing: Record<string, DecisionEntry>;
  /** The commits that recorded them, newest first */
  history: Commit[];
}

/**
 * Whether every item of a source's latest reading has a standing decision.
 * Complete says the review is finished, not that the reading found every hazard.
 */
export interface ReviewStatus {
  /** The latest reading, or null before the document has been read */
  extraction: string | null;
  outstanding: string[];
  complete: boolean;
}

/** A decision as recorded, and the hazard it created or linked. */
export interface DecisionWrite {
  decision: DecisionEntry;
  hazard: { id: string; title: string } | null;
  head_sha: string;
}

/** A reading previewed or recorded, and the version it was made at. */
export interface ExtractionWrite {
  extraction: Extraction;
  head_sha: string;
}
