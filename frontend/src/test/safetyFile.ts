/**
 * A sample safety file, for the safety components' stories and tests.
 *
 * In the shape Turva's `/api/v1/safety-files/{slug}/` serves, with two
 * hazards from a fictional deployment of home blood pressure monitoring:
 * one reduced to an acceptable level, one whose residual level blocks
 * go-live. Not app data; nothing outside tests and stories imports it.
 *
 * Every risk level here is the one Turva's matrix in `safety_file/risk.py`
 * gives, from a copy kept for sample data and checked against the server's
 * by a Django test. The app itself never works a level out (TH-008).
 */

import type {
  Assessment,
  EvidenceSubmission,
  Member,
  Post,
  SafetyFileExtras,
  ColumnMap,
  Commit,
  DocumentRef,
  DecisionEntry,
  Extraction,
  ExtractionCandidate,
  ExtractionDecisions,
  DocumentReading,
  SafetyDocumentContent,
  Hazard,
  HazardOptions,
  Mitigation,
  MitigationOptions,
  NarrativeParts,
  RiskScore,
  SafetyFile,
  SafetyFileDetail,
  SafetyProcess,
  ResponsiblePerson,
  UnavailableSafetyFile,
  ReviewStatus,
  SupplierSource,
  UnreadableItem,
  WorkshopEntry,
  WorkshopMinutes,
  WorkshopRecord,
} from "@/lib/safety";
import type { MemberOrganisation, OrganisationSummary } from "@/api/types";
import type { ResponsibleChoices } from "@/components/safety/useResponsiblePeople";
import type {
  FileTeam,
  MemberChoice,
  MitigationDelegation,
  TeamMemberStatus,
  SupplierCell,
  SupplierDocument,
  SupplierParagraph,
  SupplierPdf,
} from "@/api/types";
import { SAMPLE_DOCUMENT_BLOCKS } from "@/components/markdown-editor/sampleDocument";

/**
 * Turva's risk matrix, copied for sample data only: rows are likelihood
 * 1 to 5, columns severity 1 to 5, as in `safety_file/risk.py`.
 * `app/config/tests/test_sample_risk_matrix.py` fails if the two ever
 * differ. The app never reads this; it asks the server.
 */
export const SAMPLE_RISK_MATRIX = [
  [1, 1, 2, 2, 3],
  [1, 2, 2, 3, 4],
  [2, 2, 3, 3, 4],
  [2, 3, 3, 4, 5],
  [3, 4, 4, 5, 5],
] as const;

/** The words for each level, as `RISK_LEVEL_LABELS` in `safety_file/risk.py`. */
export const SAMPLE_RISK_LABELS = {
  1: "Acceptable",
  2: "Acceptable if cost of reduction exceeds benefit",
  3: "Undesirable",
  4: "Mandatory elimination",
  5: "Unacceptable",
} as const;

/** An assessment as the server would send it, for sample data. */
export function assessment(severity: RiskScore, likelihood: RiskScore): Assessment {
  const level = SAMPLE_RISK_MATRIX[likelihood - 1]?.[severity - 1];

  if (level === undefined) {
    throw new Error(`Severity ${severity} and likelihood ${likelihood} are off the matrix.`);
  }

  return { severity, likelihood, risk_level: level, risk_label: SAMPLE_RISK_LABELS[level] };
}

export const SAMPLE_HEAD = "a".repeat(40);

/** Reduced by its mitigation to an acceptable level. */
export const MITIGATED_HAZARD: Hazard = {
  id: "HAZ-001",
  title: "Severe hypertension reading is not escalated",
  status: "open",
  owner: "cso@riverbank.example.nhs.uk",
  created: "2026-02-11",
  updated: "2026-03-04",
  cause: "Readings are reviewed in a weekly batch.",
  effect: "Delay to treatment the pathway requires within 24 hours.",
  harm: "Avoidable stroke or hypertensive emergency.",
  initial: assessment(4, 3),
  residual: assessment(4, 1),
  requires_elimination: false,
  justification: "Residual likelihood is reduced by same-day automated flagging.",
  mitigations: ["MIT-001"],
  body: "## Notes\n\nIdentified during the pathway walkthrough. Fictional sample only.",
};

/**
 * A fictional hazard its CSO judged worse after its control, with the
 * justification layout rule 6 asks for when a residual score is higher
 * than the initial one.
 */
export const RAISED_HAZARD: Hazard = {
  ...MITIGATED_HAZARD,
  id: "HAZ-004",
  title: "Ward alert adds to alert fatigue",
  initial: assessment(3, 2),
  residual: assessment(3, 4),
  justification: "Fictional: the new alert fires so often that staff dismiss it unread.",
  mitigations: [],
};

/** Its residual level blocks go-live, with nothing yet against it. */
export const BLOCKING_HAZARD: Hazard = {
  id: "HAZ-002",
  title: "Reading attributed to the wrong patient",
  status: "open",
  owner: "it.lead@riverbank.example.nhs.uk",
  created: "2026-02-12",
  updated: "2026-02-12",
  cause: "Two patients share one monitor at home.",
  effect: "A reading is filed against the wrong record.",
  harm: "Treatment changed on another person's blood pressure.",
  initial: assessment(4, 4),
  residual: assessment(4, 4),
  requires_elimination: true,
  justification: "",
  mitigations: [],
  body: "",
};

/** Closed, with the justification a closed hazard needs. */
export const CLOSED_HAZARD: Hazard = {
  id: "HAZ-003",
  title: "Monitor cuff size is wrong for the patient",
  status: "closed",
  owner: "cso@riverbank.example.nhs.uk",
  created: "2026-02-14",
  updated: "2026-03-10",
  cause: "One cuff size is issued to everybody.",
  effect: "Readings are falsely high or low.",
  harm: "Treatment started or stopped on a wrong reading.",
  initial: assessment(3, 2),
  residual: assessment(1, 1),
  requires_elimination: false,
  justification: "Cuffs are now sized at issue and recorded in the kit log.",
  mitigations: [],
  body: "",
};

/**
 * Open, and waiting for its residual assessment until this deployment's
 * mitigations are in place (layout rule 14). It counts as the highest risk.
 */
export const UNASSESSED_HAZARD: Hazard = {
  id: "HAZ-004",
  title: "Reading delayed by a lost connection",
  status: "open",
  owner: "cso@riverbank.example.nhs.uk",
  created: "2026-03-12",
  updated: "2026-03-12",
  cause: "The monitor holds readings while it has no signal.",
  effect: "A high reading arrives hours late.",
  harm: "Treatment delayed for severe hypertension.",
  initial: assessment(2, 2),
  residual: null,
  requires_elimination: true,
  justification: "",
  mitigations: [],
  body: "",
};

export const SAMPLE_HAZARDS: Hazard[] = [MITIGATED_HAZARD, BLOCKING_HAZARD, CLOSED_HAZARD];

export const SAMPLE_MITIGATIONS: Mitigation[] = [
  {
    id: "MIT-001",
    title: "Same-day automated flagging of readings above threshold",
    status: "implemented",
    owner: "it.lead@riverbank.example.nhs.uk",
    created: "2026-02-18",
    updated: "2026-03-02",
    control_type: "technical",
    hazards: ["HAZ-001"],
    evidence: "Verified against 412 readings in the March 2026 pilot.",
    body: "",
  },
];

export const SAMPLE_HISTORY: Commit[] = [
  {
    short_sha: "aaaaaaaa",
    subject: "Link MIT-001 to HAZ-001",
    author_name: "Sam Rivers",
    author_email: "it.lead@riverbank.example.nhs.uk",
    committed_at: "2026-03-02T09:00:00Z",
  },
];

export const SAMPLE_FILE: SafetyFile = {
  id: "0b9f4e2a-5c7d-4c1e-9a3f-2d8e6b1a4c70",
  slug: "bp-at-home",
  name: "BP@Home remote blood pressure monitoring",
  standard: "DCB0160",
  standard_display: "DCB0160 (deployment)",
  organisation: "Riverbank Health Federation",
  owner_name: "Dr Anita Patel",
  visibility: "private",
  url: "/safety-files/bp-at-home",
  exists_on_disk: true,
  created_at: "2026-02-10T09:00:00Z",
  updated_at: "2026-03-10T09:00:00Z",
};

export const SAMPLE_FILE_DETAIL: SafetyFileDetail = {
  safety_file: SAMPLE_FILE,
  can_edit: true,
  repository_missing: false,
  hazards: SAMPLE_HAZARDS,
  mitigations: SAMPLE_MITIGATIONS,
  blocking: ["HAZ-002"],
  history: SAMPLE_HISTORY,
  problems: [],
  head_sha: SAMPLE_HEAD,
};

/** The file team a file adopted into an organisation records. */
export const SAMPLE_TEAM: FileTeam = {
  organisation_id: "riverbank",
  organisation_name: "Riverbank Health Federation",
  accountable: {
    user_id: "1",
    membership_id: "11",
    appointment_id: "111",
    name: "Dr Anita Patel",
    email: "a.patel@riverbank.example.nhs.uk",
  },
  collaborators: [],
  members: [],
  reason: "Adopted so the federation's CSOs can review it.",
};

/** Two files, as `GET safety-files/` lists them. */
export const SAMPLE_FILES: SafetyFile[] = [
  SAMPLE_FILE,
  {
    ...SAMPLE_FILE,
    id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
    slug: "digital-growth-charts",
    name: "Digital growth charts",
    visibility: "public",
    url: "/safety-files/digital-growth-charts",
    created_at: "2026-03-01T09:00:00Z",
    updated_at: "2026-03-01T09:00:00Z",
  },
];

/** A file the list shows as unavailable, because its team cannot be read. */
export const SAMPLE_UNAVAILABLE_FILE: UnavailableSafetyFile = {
  slug: "community-pharmacy-referrals",
  name: "Community pharmacy referrals",
  organisation: "Riverbank Health Federation",
  unavailable: true,
};

/** What `hazard-options/` serves. */
export const SAMPLE_HAZARD_OPTIONS: HazardOptions = {
  severity: [
    { value: "1", label: "1 - Minor" },
    { value: "2", label: "2 - Significant" },
    { value: "3", label: "3 - Considerable" },
    { value: "4", label: "4 - Major" },
    { value: "5", label: "5 - Catastrophic" },
  ],
  likelihood: [
    { value: "1", label: "1 - Very low" },
    { value: "2", label: "2 - Low" },
    { value: "3", label: "3 - Medium" },
    { value: "4", label: "4 - High" },
    { value: "5", label: "5 - Very high" },
  ],
  statuses: ["open", "closed", "transferred"],
};

/** What `mitigation-options/` serves. */
export const SAMPLE_MITIGATION_OPTIONS: MitigationOptions = {
  statuses: ["proposed", "implemented", "verified", "withdrawn"],
  control_types: ["elimination", "technical", "warning", "procedural"],
};

/**
 * The people the sample file may name as responsible: the owners its
 * hazards and mitigations record, so a sample record opens with its person
 * chosen.
 */
export const SAMPLE_RESPONSIBLE_PEOPLE: ResponsiblePerson[] = [
  { name: "Dr Anita Patel", email: "cso@riverbank.example.nhs.uk" },
  { name: "Sam Whitlock", email: "it.lead@riverbank.example.nhs.uk" },
];

/** The sample people, loaded, as `useResponsiblePeople` hands them to a form. */
export const SAMPLE_RESPONSIBLE: ResponsibleChoices = {
  state: "ready",
  people: SAMPLE_RESPONSIBLE_PEOPLE,
};

/**
 * A stand-in for `previewAssessment`, for stories and tests: the level
 * the server would give, with no network.
 */
export function samplePreview(severity: RiskScore, likelihood: RiskScore): Promise<Assessment> {
  return Promise.resolve(assessment(severity, likelihood));
}

/* ------------------------------------------------------------------ */
/*  Not yet in Turva's API                                             */
/* ------------------------------------------------------------------ */

/** The prose documents a DCB0160 file holds. Not yet in Turva's API. */
export const SAMPLE_DOCUMENTS: DocumentRef[] = [
  { path: "docs/index.md", title: "BP@Home remote blood pressure monitoring" },
  { path: "docs/clinical-risk-management-plan.md", title: "Clinical Risk Management Plan" },
  { path: "docs/clinical-safety-case-report.md", title: "Clinical Safety Case Report" },
];

/** A fictional supplier row Turva read: the sample reading's first candidate. */
export const SAMPLE_CANDIDATE: ExtractionCandidate = {
  id: "C-001",
  location: { table: 1, row: 1 },
  cells: [
    "dGC-49",
    "The API returns an incorrect centile",
    "A fault in the calculation library.",
    "4",
    "1",
  ],
  supplier_id: "dGC-49",
  title: "The API returns an incorrect centile",
  cause: "A fault in the calculation library.",
  effect: "",
  harm: "",
  controls: "",
  supplier_assessment: { severity: 4, likelihood: 1 },
  problems: [],
};

/**
 * A fictional supplier row scored twice, before and after the supplier's
 * controls, under a two-row heading the reader joined. The proposed map
 * reads the residual pair, as Mark Bailey decided as CSO.
 */
export const SAMPLE_TWO_SCORE_PAIRS: {
  headers: string[];
  columnMap: ColumnMap;
  candidate: ExtractionCandidate;
} = {
  headers: [
    "Ref",
    "Hazard",
    "Initial risk Severity",
    "Initial risk Likelihood",
    "Initial risk Risk",
    "Residual risk Severity",
    "Residual risk Likelihood",
    "Residual risk Risk",
  ],
  columnMap: {
    supplier_id: 0,
    title: 1,
    cause: null,
    effect: null,
    harm: null,
    controls: null,
    severity: 5,
    likelihood: 6,
  },
  candidate: {
    ...SAMPLE_CANDIDATE,
    cells: [
      "dGC-49",
      "The API returns an incorrect centile",
      "4",
      "3",
      "High",
      "4",
      "1",
      "Medium",
    ],
    cause: "",
    supplier_assessment: { severity: 4, likelihood: 1 },
  },
};

/** A fictional row with merged cells: the sample reading's unreadable item. */
export const SAMPLE_UNREADABLE: UnreadableItem = {
  id: "U-001",
  location: { table: 1, row: 3 },
  reason: "merged_cells",
  excerpt: "dGC-51 | Chart axis mislabelled for preterm infants",
};

/**
 * A fictional reading of a supplier's Word hazard table, as the server
 * sends it: one hazard, a note row whose scores are not 1 to 5, and a row
 * with merged cells that Turva could not read. No item carries a risk
 * level: the review asks the server for one.
 */
export const SAMPLE_EXTRACTION: Extraction = {
  id: "EXT-001",
  source: "SRC-001",
  source_sha256: "c".repeat(64),
  extractor: { name: "turva-docx-table", version: 1 },
  table: {
    headers: ["Hazard number", "Hazard name", "Cause", "Severity", "Likelihood"],
    locator: { table: 1 },
  },
  column_map: {
    supplier_id: 0,
    title: 1,
    cause: 2,
    effect: null,
    harm: null,
    controls: null,
    severity: 3,
    likelihood: 4,
  },
  counts: { rows_seen: 3, candidates: 2, unreadable: 1 },
  candidates: [
    SAMPLE_CANDIDATE,
    {
      id: "C-002",
      location: { table: 1, row: 2 },
      cells: ["Note", "Rows below are still being triaged.", "", "Major", ""],
      supplier_id: "Note",
      title: "Rows below are still being triaged.",
      cause: "",
      effect: "",
      harm: "",
      controls: "",
      supplier_assessment: { severity: null, likelihood: null },
      // The codes the server's reader gives: "Major" is not a number, and the likelihood cell is empty
      problems: ["severity_not_integer", "likelihood_missing"],
    },
  ],
  unreadable: [SAMPLE_UNREADABLE],
};

function paragraph(text: string, extra: Partial<SupplierParagraph> = {}): SupplierParagraph {
  return {
    kind: "paragraph",
    pieces: [{ text, bold: false, italic: false }],
    heading: null,
    list_level: null,
    ...extra,
  };
}

function cell(text: string, extra: Partial<SupplierCell> = {}): SupplierCell {
  return {
    paragraphs: [paragraph(text)],
    span: 1,
    continues_above: false,
    read: true,
    ...extra,
  };
}

/**
 * The fictional supplier document the sample reading came from, as the
 * server's walk sends it: an introduction, the hazard log Turva read as
 * table 1, with the merged row it could not read, then an older hazard log
 * further down, which Turva did not read.
 */
export const SAMPLE_SUPPLIER_DOCUMENT: SupplierDocument = {
  walk_version: 1,
  blocks: [
    paragraph("Digital growth charts: clinical safety case report", { heading: 1 }),
    paragraph("1. Introduction", { heading: 2 }),
    {
      kind: "paragraph",
      pieces: [
        { text: "This report is ", bold: false, italic: false },
        { text: "fictional", bold: true, italic: false },
        { text: ". It describes the hazards of the ", bold: false, italic: false },
        { text: "centile calculation service", bold: false, italic: true },
        { text: " and the controls the supplier applies.", bold: false, italic: false },
      ],
      heading: null,
      list_level: null,
    },
    paragraph("Clinical users see the centile on every growth chart.", { list_level: 0 }),
    paragraph("Integrators call the API from their own systems.", { list_level: 0 }),
    {
      kind: "paragraph",
      pieces: [{ picture: 1, width: 240, height: 120 }],
      heading: null,
      list_level: null,
    },
    paragraph("2. Hazard log", { heading: 2 }),
    {
      kind: "table",
      number: 1,
      rows: [
        {
          index: 0,
          cells: ["Hazard number", "Hazard name", "Cause", "Severity", "Likelihood"].map(
            (text) => cell(text),
          ),
        },
        { index: 1, cells: SAMPLE_CANDIDATE.cells.map((text) => cell(text)) },
        {
          index: 2,
          cells: ["Note", "Rows below are still being triaged.", "", "Major", ""].map((text) =>
            cell(text),
          ),
        },
        {
          index: 3,
          cells: [
            cell("dGC-51", { span: 2 }),
            cell("Chart axis mislabelled for preterm infants"),
            cell("3"),
            cell("2"),
          ],
        },
      ],
    },
    { kind: "break" },
    paragraph("Appendix A: hazard log from version 1.0", { heading: 2 }),
    paragraph("Kept for reference. Superseded by section 2."),
    {
      kind: "table",
      number: 2,
      rows: [
        { index: 0, cells: ["Hazard number", "Hazard name"].map((text) => cell(text)) },
        {
          index: 1,
          cells: ["dGC-12", "Centile shown for the wrong sex"].map((text) => cell(text)),
        },
        {
          index: 2,
          cells: [
            cell("dGC-13"),
            {
              paragraphs: [
                {
                  kind: "paragraph",
                  pieces: [{ picture: 2, width: 48, height: 48 }],
                  heading: null,
                  list_level: null,
                },
              ],
              span: 1,
              continues_above: false,
              read: true,
            },
          ],
        },
      ],
    },
  ],
};

/** A fictional hazard a CSO added from the sample reading's first row, in their own words. */
export const PROMOTED_HAZARD: Hazard = {
  ...MITIGATED_HAZARD,
  id: "HAZ-004",
  title: "Wrong centile shown for a preterm infant",
  mitigations: [],
  source: [{ ref: "SRC-001/EXT-001/C-001", supplier_id: "dGC-49" }],
};

/** Review of the sample reading before any decision: every item outstanding. */
export const SAMPLE_REVIEW: ReviewStatus = {
  extraction: "EXT-001",
  outstanding: ["C-001", "C-002", "U-001"],
  complete: false,
};

/** The sample reading before any decision. */
export const NO_DECISIONS: ExtractionDecisions = { entries: [], standing: {}, history: [] };

/** A fictional exclusion of the sample reading's note row. */
export const SAMPLE_EXCLUSION: DecisionEntry = {
  item: "C-002",
  decision: "excluded",
  reason: "A note between rows, not a hazard.",
  opened_version: "d".repeat(40),
};

/** A fictional promotion of the sample reading's first row, as HAZ-004. */
export const SAMPLE_PROMOTION: DecisionEntry = {
  item: "C-001",
  decision: "promoted",
  hazard: "HAZ-004",
  opened_version: "d".repeat(40),
};

/** A fictional scanned document: one item saying its hazards need checking by hand. */
export const SCANNED_EXTRACTION: Extraction = {
  ...SAMPLE_EXTRACTION,
  id: "EXT-002",
  extractor: { name: "turva-pdf-table", version: 1 },
  table: { headers: [], locator: {} },
  column_map: {
    supplier_id: null,
    title: null,
    cause: null,
    effect: null,
    harm: null,
    controls: null,
    severity: null,
    likelihood: null,
  },
  counts: { rows_seen: 1, candidates: 0, unreadable: 1 },
  candidates: [],
  unreadable: [
    {
      id: "U-001",
      location: {},
      reason: "no_text_layer",
      excerpt:
        "The PDF has no text to read: it is a scan or pictures of pages. Turva does not read text from images, so its hazards need transcribing by hand from the original.",
    },
  ],
};

/** A process part-way through: the supplier onboarded, no workshop yet. Not yet in Turva's API. */
export const SAMPLE_PROCESS: SafetyProcess = {
  next_step: "hold-a-hazard-workshop",
  steps: [
    {
      id: "describe-the-system",
      title: "Describe the system and its intended use",
      guide: "docs/guide/describe-the-system.md",
      cites: ["4.2.1", "4.2.2", "4.2.3"],
      done: true,
      reasons: [],
    },
    {
      id: "onboard-the-supplier",
      title: "Onboard the supplier's safety case",
      guide: "docs/guide/onboard-the-supplier.md",
      cites: ["2.5.1"],
      done: true,
      reasons: [],
    },
    {
      id: "hold-a-hazard-workshop",
      title: "Hold a hazard workshop",
      guide: "docs/guide/hold-a-hazard-workshop.md",
      cites: ["4.1.2", "4.3.1"],
      done: false,
      reasons: ["no hazard workshop has been recorded"],
    },
    {
      id: "approve-the-safety-case",
      title: "The Clinical Safety Officer approves the safety case",
      guide: "docs/guide/approve-the-safety-case.md",
      cites: ["3.3.2", "3.5.2"],
      done: false,
      reasons: ["the safety case is not yet approved"],
    },
  ],
};

/** The safety posts in the file's organisation. Not yet in Turva's API. */
export const SAMPLE_POSTS: Post[] = [
  {
    kind: "clinical_safety_officer",
    title: "Clinical Safety Officer",
    holder_id: "5f1c2a9e-0b7d-4e3a-9c61-2d8f4b7a1e30",
    holder_name: "Dr Anita Patel",
    registrations: ["GMC 7654321"],
    registration_verified: false,
  },
  {
    kind: "top_management",
    title: "Top Management",
    holder_id: null,
    holder_name: null,
    registrations: [],
    registration_verified: false,
  },
];

/** The officer, who assigns mitigations. Not yet in Turva's API. */
export const SAMPLE_CSO: Member = {
  id: "5f1c2a9e-0b7d-4e3a-9c61-2d8f4b7a1e30",
  name: "Dr Anita Patel",
};

/** The IT lead, who evidences one. Not yet in Turva's API. */
export const SAMPLE_IT_LEAD: Member = {
  id: "9a4e7c21-3f6b-4d8e-b2a0-7c5d1e9f3b46",
  name: "Sam Rivers",
};

export const SAMPLE_MEMBERS: Member[] = [SAMPLE_CSO, SAMPLE_IT_LEAD];

/** A mitigation delegated to a member, as its page receives it (ADR 0016). Fictional. */
export const SAMPLE_DELEGATION: MitigationDelegation = {
  id: "5e1a7c3b-9d2f-4b6a-8c0e-2f4d6a8b0c13",
  membership_id: "3c8e1f4a-6b2d-4a9e-8f17-5d0c9b2e4a61",
  name: "Sam Rivers",
  email: "sam.rivers@riverbank.example.nhs.uk",
  ask: "Check the daily report flags every reading above the threshold.",
  access: "active",
};

/** A delegation whose access a CSO removed: kept, for governance. Fictional. */
export const SAMPLE_REMOVED_DELEGATION: MitigationDelegation = {
  id: "8b3d5f7a-1c9e-4a2b-9d6f-0e8c2a4b6d25",
  membership_id: "6d4b8f2a-0e3c-4f9a-b1d7-3a5c7e9f1b42",
  name: "Amira Hassan",
  email: "amira.hassan@riverbank.example.nhs.uk",
  ask: "Draft the alert wording for the practice.",
  access: "removed",
};

/** A delegation still active in the record, to someone who has left: no access. Fictional. */
export const SAMPLE_LEFT_DELEGATION: MitigationDelegation = {
  id: "2f6a8c0e-4b1d-4d3f-a5c7-9e1b3d5f7a86",
  membership_id: "7a2d9c5e-1f4b-4e8a-b3c6-0e9f2d7a5b18",
  name: "Joseph Okafor",
  email: "joseph.okafor@riverbank.example.nhs.uk",
  ask: "Test the threshold change on the training system.",
  access: "left",
};

/** A delegation removed because its member was named a CSO on the file. Fictional. */
export const SAMPLE_PROMOTED_DELEGATION: MitigationDelegation = {
  id: "4c7e9a1b-3d5f-4e2a-8b6c-1f3a5c7e9b40",
  membership_id: "9e3b7d1f-5a2c-4c8e-a6f0-2b4d6e8a0c37",
  name: "Grace Mensah",
  email: "grace.mensah@riverbank.example.nhs.uk",
  ask: "Review the escalation pathway with the practice.",
  access: "promoted",
};

/** Mitigation members on a file's team, as its Clinical safety team page shows them. Fictional. */
export const SAMPLE_TEAM_MEMBERS: TeamMemberStatus[] = [
  {
    membership_id: SAMPLE_DELEGATION.membership_id,
    name: SAMPLE_DELEGATION.name,
    email: SAMPLE_DELEGATION.email,
    mitigations: ["MIT-001", "MIT-002"],
    current: true,
  },
  {
    membership_id: SAMPLE_LEFT_DELEGATION.membership_id,
    name: SAMPLE_LEFT_DELEGATION.name,
    email: SAMPLE_LEFT_DELEGATION.email,
    mitigations: ["MIT-003"],
    current: false,
  },
  {
    membership_id: SAMPLE_REMOVED_DELEGATION.membership_id,
    name: SAMPLE_REMOVED_DELEGATION.name,
    email: SAMPLE_REMOVED_DELEGATION.email,
    mitigations: [],
    current: true,
  },
];

/** Members a CSO could give a mitigation to. Fictional. */
export const SAMPLE_MEMBER_CHOICES: MemberChoice[] = [
  {
    membership_id: "9b4f2e7c-3a1d-4c6e-a8b2-6f0d1e3c5a97",
    name: "Priya Shah",
    email: "priya.shah@riverbank.example.nhs.uk",
  },
  {
    membership_id: "2e6a8d1f-5c3b-4f7a-9d2e-1b4c8f6a0e35",
    name: "Tom Hughes",
    email: "tom.hughes@supplier.example.com",
  },
];

/** A submission waiting for a CSO's decision, from the active delegation. Fictional. */
export const SAMPLE_WAITING_SUBMISSION: EvidenceSubmission = {
  id: "6b1d3f5a-7c9e-4b2d-8f4a-0c2e4a6c8e15",
  name: SAMPLE_DELEGATION.name,
  email: SAMPLE_DELEGATION.email,
  statement:
    "Flagging switched on for every practice on 4 March 2026.\nA test reading of 190/120 raised a same-day flag within five minutes.",
  references: ["Change ticket CHG-1042", "https://intranet.example.nhs.uk/flagging-test"],
  submitted_at: "2026-03-05T10:30:00+00:00",
  standing: "waiting",
  decided_by: null,
  decided_at: null,
  reason: "",
  sender_has_access: true,
  can_decide: false,
};

/** An earlier submission a CSO returned, with the reason. Fictional. */
export const SAMPLE_RETURNED_SUBMISSION: EvidenceSubmission = {
  ...SAMPLE_WAITING_SUBMISSION,
  id: "8d3f5a7c-9e1b-4d4f-a6c8-2e4a6c8e0a37",
  statement: "Flagging is switched on.",
  references: [],
  submitted_at: "2026-03-03T16:00:00+00:00",
  standing: "returned",
  decided_by: "Dr Anita Patel",
  decided_at: "2026-03-04T09:15:00+00:00",
  reason: "Say when it was switched on, and what test showed a flag being raised.",
};

/** A submission a CSO verified. Fictional. */
export const SAMPLE_VERIFIED_SUBMISSION: EvidenceSubmission = {
  ...SAMPLE_WAITING_SUBMISSION,
  id: "0f5a7c9e-1b3d-4f6a-8c0e-4a6c8e0a2c59",
  standing: "verified",
  decided_by: "Dr Anita Patel",
  decided_at: "2026-03-06T11:00:00+00:00",
};

/** A submission its sender replaced before anyone decided it. Fictional. */
export const SAMPLE_REPLACED_SUBMISSION: EvidenceSubmission = {
  ...SAMPLE_WAITING_SUBMISSION,
  id: "2a7c9e1b-3d5f-4a8c-ae2a-6c8e0a2c4e71",
  statement: "Flagging switched on for every practice.",
  references: [],
  submitted_at: "2026-03-05T09:00:00+00:00",
  standing: "replaced",
};

/** The first sample mitigation, named so stories need no index. */
export const FLAGGING_MITIGATION: Mitigation = SAMPLE_MITIGATIONS[0] ?? {
  id: "MIT-001",
  title: "Same-day automated flagging of readings above threshold",
  status: "implemented",
  owner: "it.lead@riverbank.example.nhs.uk",
  created: "2026-02-18",
  updated: "2026-03-02",
  control_type: "technical",
  hazards: ["HAZ-001"],
  evidence: "",
  body: "",
};

/** What the sign-off and process components read about the file. Not yet in Turva's API. */
export const SAMPLE_EXTRAS: SafetyFileExtras = {
  safety_file: SAMPLE_FILE,
  status: "draft",
  documents: SAMPLE_DOCUMENTS,
  posts: SAMPLE_POSTS,
  process: SAMPLE_PROCESS,
  sign_offs: null,
  members: SAMPLE_MEMBERS,
};

/** The same, as its officer sees it, able to approve. Not yet in Turva's API. */
export const SAMPLE_EXTRAS_FOR_CSO: SafetyFileExtras = {
  ...SAMPLE_EXTRAS,
  sign_offs: {
    can_approve: true,
    can_accept: false,
    two_factor_enabled: true,
    tags: [],
    unassessed_residual: [],
  },
};

/* ------------------------------------------------------------------ */
/*  A document, as the document route sends it                         */
/* ------------------------------------------------------------------ */

/**
 * One document's typed nodes, as an ordinary document has them: headings,
 * a table with a mailto link, an admonition, a link to another document
 * and a reference. `SAMPLE_DOCUMENT_WITH_GAPS` adds what Turva leaves out.
 */
export const SAMPLE_DOCUMENT: SafetyDocumentContent = {
  key: "safety-case",
  title: "Clinical safety case report",
  path: "docs/safety-case.md",
  source_commit: SAMPLE_HEAD,
  version: 3,
  available: true,
  unsupported: 0,
  blocks: [
    {
      type: "element",
      tag: "h2",
      attrs: { id: "system" },
      children: [{ type: "text", text: "1. System" }],
    },
    {
      type: "element",
      tag: "p",
      children: [
        { type: "element", tag: "strong", children: [{ type: "text", text: "BP@Home" }] },
        { type: "text", text: " remote blood pressure monitoring. See the " },
        {
          type: "document",
          document: "hazard-log",
          fragment: "open-hazards",
          children: [{ type: "text", text: "hazard log" }],
        },
        { type: "text", text: "." },
        { type: "reference", text: "DCB0160 2.3" },
      ],
    },
    {
      type: "element",
      tag: "h2",
      attrs: { id: "officer" },
      children: [{ type: "text", text: "2. Clinical Safety Officer" }],
    },
    {
      type: "element",
      tag: "table",
      children: [
        {
          type: "element",
          tag: "tbody",
          children: [
            {
              type: "element",
              tag: "tr",
              children: [
                { type: "element", tag: "td", children: [{ type: "text", text: "Name" }] },
                {
                  type: "element",
                  tag: "td",
                  children: [{ type: "text", text: "Dr Anita Patel" }],
                },
              ],
            },
            {
              type: "element",
              tag: "tr",
              children: [
                { type: "element", tag: "td", children: [{ type: "text", text: "Contact" }] },
                {
                  type: "element",
                  tag: "td",
                  children: [
                    {
                      type: "external",
                      href: "mailto:a.patel@riverbank.example.nhs.uk",
                      children: [{ type: "text", text: "a.patel@riverbank.example.nhs.uk" }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      type: "admonition",
      kind: "warning",
      title: "Residual risk",
      collapsible: false,
      children: [
        {
          type: "element",
          tag: "p",
          children: [
            { type: "text", text: "Two hazards remain at a derived residual risk level of 3." },
          ],
        },
      ],
    },
  ],
};

/**
 * The same document with an image the server left out, and text that
 * looks like HTML, which must show as text and create nothing.
 */
export const SAMPLE_DOCUMENT_WITH_GAPS: SafetyDocumentContent = {
  ...SAMPLE_DOCUMENT,
  unsupported: 1,
  blocks: [
    ...SAMPLE_DOCUMENT.blocks,
    { type: "unsupported", description: "an image (Pathway diagram)." },
    {
      type: "element",
      tag: "p",
      children: [{ type: "text", text: '<img src=x onerror="alert(1)"> stays text.' }],
    },
  ],
};

/** A supplier's DCB0129 recorded in the sample file, its original held whole. */
export const SAMPLE_SOURCE: SupplierSource = {
  id: "SRC-001",
  status: "active",
  title: "ExampleRecord clinical safety case report",
  supplier: "Example Supplier Ltd (fictional)",
  supplier_reference: "EXR-CSCR-0042",
  supplier_version: "3.1",
  supplier_date: "2026-05-01",
  original: {
    media_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    size_bytes: 48213,
    sha256: "9f2c0e1d7b4a6c8e5f3a2b1d0c9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e",
    supplied_filename: "EXR CSCR v3.1 FINAL.docx",
  },
  supersedes: null,
  superseded_by: null,
  withdrawn_reason: "",
  original_available: true,
};

/** An earlier version, superseded by SRC-001's successor and withdrawn. */
export const WITHDRAWN_SOURCE: SupplierSource = {
  ...SAMPLE_SOURCE,
  id: "SRC-002",
  status: "withdrawn",
  supplier_version: "3.0",
  supplier_date: null,
  original: {
    ...SAMPLE_SOURCE.original,
    media_type: "application/pdf",
    sha256: "0".repeat(64),
    supplied_filename: "EXR CSCR v3.0.pdf",
  },
  withdrawn_reason: "Uploaded in error: the wrong release.",
  original_available: false,
};

/** The sample supplier document as a text PDF, read by Turva's PDF reader. */
export const PDF_SOURCE: SupplierSource = {
  ...SAMPLE_SOURCE,
  original: {
    ...SAMPLE_SOURCE.original,
    media_type: "application/pdf",
    supplied_filename: "EXR CSCR v3.1 FINAL.pdf",
  },
};

/**
 * The sample reading as Turva's PDF reader records it: each row on page 2,
 * with its box, and the table's box, so the reading pages can outline them.
 */
export const PDF_EXTRACTION: Extraction = {
  ...SAMPLE_EXTRACTION,
  extractor: { name: "turva-pdf-table", version: 2 },
  table: {
    ...SAMPLE_EXTRACTION.table,
    locator: { pages: [2], tables: [1], boxes: [{ page: 2, box: [0.05, 0.2, 0.95, 0.52] }] },
  },
  candidates: SAMPLE_EXTRACTION.candidates.map((candidate, index) => ({
    ...candidate,
    location: { ...candidate.location, page: 2 },
    box: [0.05, 0.28 + index * 0.08, 0.95, 0.36 + index * 0.08],
  })),
  unreadable: SAMPLE_EXTRACTION.unreadable.map((item) => ({
    ...item,
    location: { ...item.location, page: 2 },
    box: [0.05, 0.44, 0.95, 0.52],
  })),
};

/** The same reading recorded before Turva's PDF reader kept boxes: no highlight. */
export const PDF_EXTRACTION_WITHOUT_BOXES: Extraction = {
  ...PDF_EXTRACTION,
  extractor: { name: "turva-pdf-table", version: 1 },
  table: { ...PDF_EXTRACTION.table, locator: { pages: [2], tables: [1] } },
  candidates: SAMPLE_EXTRACTION.candidates.map((candidate) => ({
    ...candidate,
    location: { ...candidate.location, page: 2 },
  })),
  unreadable: SAMPLE_EXTRACTION.unreadable.map((item) => ({
    ...item,
    location: { ...item.location, page: 2 },
  })),
};

/** The sample PDF's pages, A4 landscape, as the server sends them. */
export const SAMPLE_SUPPLIER_PDF: SupplierPdf = {
  pages: [
    { number: 1, width: 842, height: 595 },
    { number: 2, width: 842, height: 595 },
    { number: 3, width: 842, height: 595 },
  ],
};

/** SRC-001's history, newest first: the upload is the last entry. */
export const SAMPLE_SOURCE_HISTORY: Commit[] = [
  {
    short_sha: "bbbbbbbb",
    subject: "feat(SRC-001): add supplier document ExampleRecord clinical safety case report",
    author_name: "Dr Anita Patel",
    author_email: "a.patel@riverbank.example.nhs.uk",
    committed_at: "2026-05-04T10:30:00Z",
  },
];

/**
 * A narrative opened part by part, as Turva sends it to an editor: the
 * sample document's parts, two of them locked.
 */
export const SAMPLE_NARRATIVE: NarrativeParts = {
  blocks: [...SAMPLE_DOCUMENT_BLOCKS],
  unavailable: null,
};

/**
 * The sample hazard's narrative, `MITIGATED_HAZARD.body`, as the detail
 * route reads it with the server's reader: a heading, then a paragraph.
 */
export const SAMPLE_NARRATIVE_READING: DocumentReading = {
  available: true,
  unsupported: 0,
  blocks: [
    {
      type: "element",
      tag: "h2",
      attrs: { id: "notes" },
      children: [{ type: "text", text: "Notes" }],
    },
    {
      type: "element",
      tag: "p",
      children: [
        {
          type: "text",
          text: "Identified during the pathway walkthrough. Fictional sample only.",
        },
      ],
    },
  ],
};

/** A record with no narrative, as the detail route reads it: nothing to draw. */
export const NO_NARRATIVE_READING: DocumentReading = {
  available: true,
  unsupported: 0,
  blocks: [],
};

/**
 * A narrative with a list, a link to the file's plan, a callout and an
 * image, as the server reads it. Turva leaves the image out, marks where
 * it was and counts it as not shown.
 */
export const RICH_NARRATIVE_READING: DocumentReading = {
  available: true,
  unsupported: 1,
  blocks: [
    {
      type: "element",
      tag: "ul",
      children: [
        {
          type: "element",
          tag: "li",
          children: [{ type: "text", text: "Check the threshold" }],
        },
        { type: "element", tag: "li", children: [{ type: "text", text: "Replay the pilot" }] },
      ],
    },
    {
      type: "element",
      tag: "p",
      children: [
        { type: "text", text: "See the " },
        {
          type: "document",
          document: "risk-management-plan",
          children: [{ type: "text", text: "risk management plan" }],
        },
        { type: "text", text: " before release." },
      ],
    },
    {
      type: "admonition",
      kind: "warning",
      title: "Fictional check",
      collapsible: false,
      children: [
        {
          type: "element",
          tag: "p",
          children: [{ type: "text", text: "Check each reading twice." }],
        },
      ],
    },
    {
      type: "element",
      tag: "p",
      children: [{ type: "unsupported", description: "An image (A fictional chart)." }],
    },
  ],
};

/** A narrative whose formatting the server's reader refused, sent as read-only text. */
export const REFUSED_NARRATIVE_READING: DocumentReading = {
  available: false,
  reason: "unsupported-formatting",
  message:
    "Turva cannot faithfully display this narrative's formatting. No formatted interpretation is shown. The committed Markdown source below is read-only text, not rendered HTML; review its markup before relying on the content.",
  source: '## Notes\n\n<div style="color: red">Fictional kept text</div>\n',
  blocks: [],
  unsupported: 0,
};

/** An organisation where the person holds a current CSO appointment. */
export const SAMPLE_APPOINTED_ORGANISATION: MemberOrganisation = {
  id: "a1b2c3d4-0000-4000-8000-000000000001",
  name: "Riverbank Health Federation",
  standards: ["DCB0160", "DCB0129"],
  activated: true,
  membership: {
    id: "a1b2c3d4-0000-4000-8000-000000000011",
    user_id: "a1b2c3d4-0000-4000-8000-000000000021",
    name: "Dr Anita Patel",
    email: "a.patel@riverbank.example.nhs.uk",
    active: true,
    is_administrator: true,
    is_cso: true,
    eligible_cso: true,
    appointment_id: "a1b2c3d4-0000-4000-8000-000000000031",
    profile_declared: true,
    revision: 1,
  },
};

/** An organisation the person administers, without a CSO appointment. */
export const SAMPLE_UNAPPOINTED_ORGANISATION: MemberOrganisation = {
  id: "a1b2c3d4-0000-4000-8000-000000000002",
  name: "Hillside Fictional Practice",
  standards: ["DCB0160", "DCB0129"],
  activated: true,
  membership: {
    id: "a1b2c3d4-0000-4000-8000-000000000012",
    user_id: "a1b2c3d4-0000-4000-8000-000000000021",
    name: "Dr Anita Patel",
    email: "a.patel@riverbank.example.nhs.uk",
    active: true,
    is_administrator: true,
    is_cso: false,
    eligible_cso: false,
    appointment_id: null,
    profile_declared: true,
    revision: 1,
  },
};

/** A person's organisations, as the create form reads them. */
export const SAMPLE_CREATION_ORGANISATIONS: OrganisationSummary[] = [
  SAMPLE_APPOINTED_ORGANISATION,
  SAMPLE_UNAPPOINTED_ORGANISATION,
];

/** The organisation members' names offered to the person recording a workshop. */
export const SAMPLE_ATTENDEE_NAMES = [
  "Dr Anita Patel",
  "Fictional Priya Shah",
  "Fictional Sam Okafor",
  "Fictional Tom Wright",
];

/** A workshop with only its days given, as one recorded before the details existed. */
function dated(
  number: number,
  held_on: string,
  next_due_by: string | null,
  recorded_at: string,
): WorkshopEntry {
  return {
    number,
    held_on,
    next_due_by,
    title: null,
    reason: null,
    reason_other: null,
    attendees: [],
    has_minutes: false,
    recorded_by_name: "Dr Anita Patel",
    recorded_at,
  };
}

/** A workshop with every detail given, and minutes written. */
export const DETAILED_WORKSHOP: WorkshopEntry = {
  ...dated(1, "2026-12-14", "2027-06-01", "2026-12-15T09:30:00+00:00"),
  title: "Go-live hazard workshop",
  reason: "first_deployment",
  attendees: ["Dr Anita Patel", "Fictional Sam Okafor", "Fictional Visitor from the supplier"],
  has_minutes: true,
};

/**
 * Minutes for `DETAILED_WORKSHOP`, as the server reads them: a heading and
 * a paragraph. Fictional, with no patient data.
 */
export const SAMPLE_MINUTES_READING: DocumentReading = {
  available: true,
  unsupported: 0,
  blocks: [
    {
      type: "element",
      tag: "h2",
      attrs: { id: "outcome" },
      children: [{ type: "text", text: "Outcome" }],
    },
    {
      type: "element",
      tag: "p",
      children: [
        {
          type: "text",
          text: "Two new hazards were raised. The supplier will send an updated safety case.",
        },
      ],
    },
  ],
};

/** `DETAILED_WORKSHOP` and its minutes, read by someone who may edit the file. */
export const SAMPLE_WORKSHOP_MINUTES: WorkshopMinutes = {
  safety_file: { name: SAMPLE_FILE.name, slug: SAMPLE_FILE.slug },
  workshop: DETAILED_WORKSHOP,
  reading: SAMPLE_MINUTES_READING,
  editing: SAMPLE_NARRATIVE,
  can_edit: true,
  head_sha: SAMPLE_HEAD,
};

/** A workshop with no minutes yet, read by someone who may edit the file. */
export const NO_MINUTES: WorkshopMinutes = {
  ...SAMPLE_WORKSHOP_MINUTES,
  workshop: { ...DETAILED_WORKSHOP, has_minutes: false },
  reading: null,
  editing: { blocks: [], unavailable: null },
};

/** The parts a new workshop's minutes open on: none, as an empty document. */
export const NEW_MINUTES: NarrativeParts = { blocks: [], unavailable: null };

/** A file with no workshop recorded, read by its accountable CSO (ADR 0019). */
export const NO_WORKSHOPS: WorkshopRecord = {
  latest: null,
  workshops: [],
  can_record: true,
  attendee_names: SAMPLE_ATTENDEE_NAMES,
  new_minutes: NEW_MINUTES,
  head_sha: SAMPLE_HEAD,
};

/** A file whose last workshop gave a day the next is due by. */
export const RECORDED_WORKSHOPS: WorkshopRecord = {
  latest: dated(1, "2026-12-14", "2027-06-01", "2026-12-15T09:30:00+00:00"),
  workshops: [dated(1, "2026-12-14", "2027-06-01", "2026-12-15T09:30:00+00:00")],
  can_record: true,
  attendee_names: SAMPLE_ATTENDEE_NAMES,
  new_minutes: NEW_MINUTES,
  head_sha: SAMPLE_HEAD,
};

/** A file whose one workshop gave every detail. */
export const DETAILED_WORKSHOPS: WorkshopRecord = {
  latest: DETAILED_WORKSHOP,
  workshops: [DETAILED_WORKSHOP],
  can_record: true,
  attendee_names: SAMPLE_ATTENDEE_NAMES,
  new_minutes: NEW_MINUTES,
  head_sha: SAMPLE_HEAD,
};

/**
 * A file where a workshop was recorded late, after a newer one, with no due
 * date. The latest recorded is the one that counts, so it comes first in
 * the Workshops table though it was held earlier. The second gives a title
 * and a reason of Other.
 */
export const LATE_RECORDED_WORKSHOPS: WorkshopRecord = {
  latest: dated(3, "2026-11-30", null, "2026-12-20T14:05:00+00:00"),
  workshops: [
    dated(1, "2026-06-10", "2026-12-10", "2026-06-11T10:00:00+00:00"),
    {
      ...dated(2, "2026-12-14", "2027-06-01", "2026-12-15T09:30:00+00:00"),
      title: "Ward expansion review",
      reason: "other",
      reason_other: "New ward opening",
    },
    dated(3, "2026-11-30", null, "2026-12-20T14:05:00+00:00"),
  ],
  can_record: true,
  attendee_names: SAMPLE_ATTENDEE_NAMES,
  new_minutes: NEW_MINUTES,
  head_sha: SAMPLE_HEAD,
};
