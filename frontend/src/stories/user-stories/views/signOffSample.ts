/**
 * The sample data the journey's user story 13, "CSO signs off the DCB0160",
 * shows on every step: one safety file, the one version the CSO approves,
 * and the changes around it.
 *
 * Made up for the story, and never imported by the app. Turva has no
 * sign-off yet, so nothing here is read from a server, and every name is
 * a job title, not a person.
 */

import type { Commit, DocumentRef, SafetyProcess } from "@/lib/safety";

/** The safety file the story follows, as Turva's demo names it. */
export const SAMPLE_FILE = {
  name: "BP@Home remote blood pressure monitoring",
  subtitle: "DCB0160 - deploying a system · Riverbank Health Federation",
  path: "/safety-files/demo-bp-at-home",
  shortName: "BP@Home",
} as const;

/** The exact version the CSO approves, in full: at sign-off it is the evidence. */
export const APPROVED_VERSION = "3f9c2a71d84e05b6c39f7a2e18d4b60c5a97e3f1";

/** The first eight characters of the approved version, as Turva shortens one. */
export const APPROVED_VERSION_SHORT = APPROVED_VERSION.slice(0, 8);

/** The version a team member makes after sign-off, by editing a hazard. */
export const LATER_VERSION = "b81e4d09a2c7f53e6d1a98c4f02b7e35d6c91a48";

/** Who signs, by their job, never by a name. */
export const SIGNER = {
  name: "the accountable CSO",
  email: "accountable.cso@example.nhs.uk",
  registration: "GMC 0000000 (sample)",
} as const;

/** The day of the sign-off, as the story tells it. */
export const SIGNED_ON = "4 December 2026";

/** The prose documents the file holds, as the template made them. */
export const SAMPLE_DOCUMENTS: DocumentRef[] = [
  { title: "Clinical risk management plan", path: "docs/clinical-risk-management-plan.md" },
  { title: "Hazard log", path: "docs/hazards/index.md" },
  { title: "Clinical safety case report", path: "docs/clinical-safety-case-report.md" },
];

/** Where the file stands in its process: every step done but the sign-off. */
export const READY_PROCESS: SafetyProcess = {
  steps: [
    {
      id: "plan",
      title: "Write the clinical risk management plan",
      guide: "docs/guide/plan.md",
      cites: [],
      done: true,
      reasons: [],
    },
    {
      id: "hazards",
      title: "Identify the hazards",
      guide: "docs/guide/identify-the-hazards.md",
      cites: [],
      done: true,
      reasons: [],
    },
    {
      id: "controls",
      title: "Control the risks",
      guide: "docs/guide/control-the-risks.md",
      cites: [],
      done: true,
      reasons: [],
    },
    {
      id: "sign-off",
      title: "Sign the safety case off",
      guide: "docs/guide/sign-off.md",
      cites: [],
      done: false,
      reasons: ["The safety case report has not been approved at the current version."],
    },
  ],
  next_step: "sign-off",
};

/** The same process after a change: the sign-off is outstanding again. */
export const CHANGED_PROCESS: SafetyProcess = {
  ...READY_PROCESS,
  steps: READY_PROCESS.steps.map((step) =>
    step.id === "sign-off"
      ? {
          ...step,
          reasons: [
            `The file has changed since its approval at version ${APPROVED_VERSION_SHORT}.`,
          ],
        }
      : step,
  ),
};

const TEAM_MEMBER = {
  author_name: "a team member",
  author_email: "team.member@example.nhs.uk",
} as const;

/** The audit trail before the sign-off, newest first. */
const BEFORE_SIGN_OFF: readonly Commit[] = [
  {
    short_sha: APPROVED_VERSION_SHORT,
    subject: "Update the clinical safety case report",
    author_name: SIGNER.name,
    author_email: SIGNER.email,
    committed_at: "2026-12-03T16:42:00Z",
  },
  {
    short_sha: "9d2b6e40",
    subject: "Record evidence for MIT-004",
    ...TEAM_MEMBER,
    committed_at: "2026-12-02T11:05:00Z",
  },
  {
    short_sha: "51c8a3f7",
    subject: "Score the risk of HAZ-006",
    author_name: SIGNER.name,
    author_email: SIGNER.email,
    committed_at: "2026-12-01T14:20:00Z",
  },
];

/** The commit that records the approval. */
const APPROVAL: Commit = {
  short_sha: "a81d07c4",
  subject: `Approved for go-live at version ${APPROVED_VERSION_SHORT}`,
  author_name: SIGNER.name,
  author_email: SIGNER.email,
  committed_at: "2026-12-04T10:15:00Z",
};

/** The audit trail just after the sign-off, newest first. */
export const SIGNED_OFF_HISTORY: readonly Commit[] = [APPROVAL, ...BEFORE_SIGN_OFF];

/** The change a team member makes after the sign-off: an edit to a hazard. */
export const LATER_CHANGE: Commit = {
  short_sha: LATER_VERSION.slice(0, 8),
  subject: "Update HAZ-003",
  ...TEAM_MEMBER,
  committed_at: "2026-12-07T09:30:00Z",
};
