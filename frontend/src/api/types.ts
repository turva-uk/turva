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
}

export interface Session {
  authenticated: boolean;
  user: User | null;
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
  url: string;
  exists_on_disk: boolean;
  created_at: string;
  updated_at: string;
}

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
  residual: Assessment;
  cause: string;
  effect: string;
  harm: string;
  justification: string;
  mitigations: string[];
  requires_elimination: boolean;
  body: string;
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
  /** Hazard IDs still open at a residual risk level requiring elimination. */
  blocking?: string[];
  history?: Commit[];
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

export interface OrganisationSummary {
  id: string;
  name: string;
  membership: OrganisationMember;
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
}

export interface OrganisationDetail extends OrganisationSummary {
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

export interface FileTeam {
  organisation_id: string;
  organisation_name: string;
  accountable: TeamPerson;
  collaborators: TeamPerson[];
  reason: string;
}

export interface FileTeamDetail {
  file_name: string;
  slug: string;
  team: FileTeam | null;
  head_sha: string;
  can_manage: boolean;
  choices: { id: string; name: string; csos: OrganisationMember[] }[];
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
}

export interface HazardOptions {
  severity: { value: string; label: string }[];
  likelihood: { value: string; label: string }[];
  statuses: string[];
}

export interface MitigationDetail {
  safety_file: SafetyFile;
  can_edit: boolean;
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

export interface SafetyDocumentContent {
  key: string;
  title: string;
  path: string;
  /** The full commit the document was read at. */
  source_commit: string;
  /** How many saved changes this document has had, not an approval. Null when
   *  the document cannot be read. */
  version: number | null;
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
export interface SafetyDocumentChanges {
  /** The saves that changed the document after it was opened, oldest first */
  commits: Commit[];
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

/** A save of a document's parts, checked against the version that was opened. */
export interface SafetyDocumentSave {
  /** The full commit the editor opened, never a fresher one */
  expected_head: string;
  /** Each part in order: kept by its id, or written anew */
  entries: SaveEntry[];
}
