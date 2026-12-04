/**
 * Sample data for the journey's user story 10, "CSO reads over import
 * from DCB0129": the hazard table in a made-up supplier's DCB0129, as Turva would
 * read it, and the hazards the CSO adds from it.
 *
 * Made up for the story, and never imported by the app. The shape follows
 * the proposal in `specifications/supplier-input-storage.md`: each row
 * keeps its cells exactly as the supplier wrote them, a row Turva could
 * not read is kept with its reason, and the supplier's scores stay with
 * the supplier's row. Turva stores no supplier risk level; the supplier's
 * own Risk column survives only as a cell.
 */

import type { Hazard, RiskScore } from "@/lib/safety";
import { assessment } from "@/test/safetyFile";

/** Where the made-up pages sit: the demo file, and its supplier's document. */
export const FILE_PATH = "/safety-files/demo-bp-at-home";
export const SOURCES_PATH = `${FILE_PATH}/supplier-documents`;
export const SOURCE_PATH = `${SOURCES_PATH}/SRC-001`;
export const HAZARDS_PATH = `${FILE_PATH}/hazards`;

/**
 * The space a story's views leave above a highlighted element, so the
 * highlight's red label sits clear of whatever is above it.
 */
export const LABEL_ROOM = "2.75rem";

/** What the side bar calls the supplier's document. */
const SOURCE_LABEL = "BP@Home clinical safety case";

/** The side bar's trail down to the supplier's document. */
export const SOURCE_TRAIL = [
  { parent: "/safety-files", to: FILE_PATH, label: "BP@Home" },
  { parent: FILE_PATH, to: SOURCES_PATH, label: "Supplier documents" },
  { parent: SOURCES_PATH, to: SOURCE_PATH, label: SOURCE_LABEL },
] as const;

/** The side bar's trail down to the hazard log. */
export const HAZARDS_TRAIL = [
  { parent: "/safety-files", to: FILE_PATH, label: "BP@Home" },
  { parent: FILE_PATH, to: HAZARDS_PATH, label: "Hazards" },
] as const;

/** The supplier's document, as it describes itself. Not verified by Turva. */
export const SAMPLE_SOURCE = {
  title: SOURCE_LABEL,
  supplier: "Example Supplier Ltd",
  version: "4.2",
  table: "Table 4, Hazard log",
} as const;

/** The supplier's column headings, in the order the table has them. */
export const SUPPLIER_HEADINGS = [
  "Ref",
  "Hazard",
  "Cause",
  "Effect",
  "Harm",
  "Controls",
  "Severity",
  "Likelihood",
  "Risk",
] as const;

/** One row Turva read, with its cells exactly as the supplier wrote them. */
export type ReadRow = {
  kind: "read";
  /** The row's place in the supplier's table, counting the heading as 0 */
  row: number;
  /** Every cell, verbatim, in the supplier's column order */
  cells: readonly [string, string, string, string, string, string, string, string, string];
};

/** One row Turva could not read, kept with why. */
export type UnreadableRow = {
  kind: "unreadable";
  row: number;
  /** What text Turva could see, verbatim */
  excerpt: string;
  /** Why it could not be read, in words */
  reason: string;
};

export type SupplierRow = ReadRow | UnreadableRow;

/** What Turva made of a read row: copies of its cells, never rewritten. */
export type Candidate = {
  ref: string;
  hazard: string;
  cause: string;
  effect: string;
  harm: string;
  controls: string;
  /** The supplier's own scores, kept with the row and never carried over */
  supplierSeverity: string;
  supplierLikelihood: string;
};

/** The candidate Turva made of *row*, each field a copy of one cell. */
export function candidateFrom(row: ReadRow): Candidate {
  const [ref, hazard, cause, effect, harm, controls, severity, likelihood] = row.cells;

  return {
    ref,
    hazard,
    cause,
    effect,
    harm,
    controls,
    supplierSeverity: severity,
    supplierLikelihood: likelihood,
  };
}

export const H01: ReadRow = {
  kind: "read",
  row: 1,
  cells: [
    "H-01",
    "High reading not flagged to the practice",
    "Alert threshold set wrongly, or the alert is not delivered",
    "The practice does not see a high reading",
    "Delayed treatment of severe hypertension, leading to stroke",
    "Configurable thresholds; alert delivery log",
    "4",
    "2",
    "Medium",
  ],
};

export const H05: ReadRow = {
  kind: "read",
  row: 5,
  cells: [
    "H-05",
    "Reminder text message not sent",
    "Text message gateway unavailable",
    "Patient misses a scheduled reading",
    "Delayed detection of raised blood pressure",
    "Gateway monitoring; reminder in the app as a backup",
    "2",
    "2",
    "Low",
  ],
};

export const UNREADABLE: UnreadableRow = {
  kind: "unreadable",
  row: 6,
  excerpt: "H-06 / H-07 (see appendix B)",
  reason: "merged cells",
};

/** Every row of the supplier's table, in its order. */
export const SUPPLIER_ROWS: readonly SupplierRow[] = [
  H01,
  {
    kind: "read",
    row: 2,
    cells: [
      "H-02",
      "Reading saved to the wrong patient's account",
      "One monitor or login shared between people at home",
      "A reading is filed in another patient's record",
      "Treatment changed on another person's reading",
      "One account per device; patient's name shown before each reading",
      "4",
      "2",
      "Medium",
    ],
  },
  {
    kind: "read",
    row: 3,
    cells: [
      "H-03",
      "Reading taken with a faulty or unvalidated cuff",
      "Patient uses their own unvalidated monitor, or a damaged cuff",
      "Inaccurate readings are recorded",
      "Treatment started or stopped on a wrong reading",
      "Only validated monitors can be paired with the app",
      "3",
      "3",
      "Medium",
    ],
  },
  {
    kind: "read",
    row: 4,
    cells: [
      "H-04",
      "Readings fail to reach the GP record",
      "The link to the GP system fails without warning",
      "Readings are missing from the patient's record",
      "Deterioration is missed",
      "Link monitored; failed transfers reported to the supplier",
      "3",
      "2",
      "Low",
    ],
  },
  H05,
  UNREADABLE,
];

/** The title the CSO gives H-01, in their own words. */
export const H01_LOCAL_TITLE =
  "Reading above the escalation threshold is not acted on promptly";

/** The reason the CSO leaves H-05 out. */
export const H05_REASON = "Text reminders are switched off in this deployment.";

/** The CSO's note on the row Turva could not read. */
export const UNREADABLE_NOTE =
  "Both cover the app's offline mode, which this deployment does not use.";

/** A hazard the CSO added from the supplier's table, scored for this deployment. */
function added(
  id: string,
  title: string,
  cause: string,
  scores: { severity: RiskScore; likelihood: RiskScore },
): Hazard {
  const scored = assessment(scores.severity, scores.likelihood);

  return {
    id,
    title,
    status: "open",
    owner: "a.patel@riverbank.example.nhs.uk",
    created: "2026-12-04",
    updated: "2026-12-04",
    cause,
    effect: "",
    harm: "",
    initial: scored,
    // No controls are recorded against it yet, so its residual risk is
    // its initial risk until the team adds them.
    residual: scored,
    requires_elimination: scored.risk_level >= 4,
    justification: "",
    mitigations: [],
    body: "",
  };
}

/** The four hazards the CSO added, with levels from Turva's matrix. */
export const ADDED_HAZARDS: Hazard[] = [
  added(
    "HAZ-001",
    H01_LOCAL_TITLE,
    "Alert threshold set wrongly, or the alert is not delivered",
    { severity: 4, likelihood: 3 },
  ),
  added(
    "HAZ-002",
    "Reading saved to the wrong patient's account",
    "One monitor or login shared between people at home",
    { severity: 4, likelihood: 2 },
  ),
  added(
    "HAZ-003",
    "Reading taken with a faulty or unvalidated cuff",
    "Patient uses their own unvalidated monitor, or a damaged cuff",
    { severity: 3, likelihood: 3 },
  ),
  added(
    "HAZ-004",
    "Readings fail to reach the GP record",
    "The link to the GP system fails without warning",
    { severity: 3, likelihood: 2 },
  ),
];
