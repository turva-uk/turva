/**
 * A fictional conflict for stories: a document somebody else saved while
 * the person was editing it. Nothing here is a real safety case.
 *
 * The person changed the second part and added one; Joseph Okafor changed
 * the hazard summary, and Dr Anita Patel deleted the last part. Each
 * change sits apart from the others, since changes that touch are a clash.
 */

import type { SafetyDocumentChanges, SavedChange } from "@/api/types";
import type { OpenedBlock, SaveEntry } from "./blocks";
import type { ClashSide, DeletedParts } from "./conflictEditing";
import { compareVersions } from "./conflict";
import type { DocumentConflict } from "./conflictEditing";
import { structureOf } from "./structure";

/**
 * A version's blocks, numbered by position, each hashed by its text. The
 * positions in `locked` are locked parts, which Turva cannot edit safely.
 */
/**
 * A version of a fictional document. The locked parts are content tabs,
 * which people write in a Zensical site and Turva always locks: nobody
 * can type a locked part in Turva, so a clash in one comes from somebody
 * changing the file outside it.
 */
function version(texts: readonly string[], locked: readonly number[] = []): OpenedBlock[] {
  return texts.map((text, id) => ({
    id,
    kind: locked.includes(id) ? "tabs" : text.startsWith("#") ? "heading" : "paragraph",
    text,
    sha256: `fictional hash of ${text}`,
    structure: structureOf(text),
    editable: !locked.includes(id),
  }));
}

function keep(block: OpenedBlock | undefined): SaveEntry {
  if (!block) throw new Error("No such block");

  return { kept: block.id, hash: block.sha256 };
}

function write(text: string): SaveEntry {
  return { text, structure: structureOf(text) };
}

const OKAFOR: SavedChange = {
  short_sha: "a1b2c3d4",
  subject: "docs: update the hazard summary",
  author_name: "Joseph Okafor",
  author_email: "j.okafor@riverbank.example.nhs.uk",
  committed_at: "2026-12-07T14:20:00Z",
  by_you: false,
};

const PATEL: SavedChange = {
  short_sha: "e5f6a7b8",
  subject: "docs: tidy the introduction",
  author_name: "Dr Anita Patel",
  author_email: "a.patel@riverbank.example.nhs.uk",
  committed_at: "2026-12-07T14:35:00Z",
  by_you: false,
};

const OPENED = version([
  "## Introduction",
  "This report covers BP@Home, a fictional blood pressure service.",
  "It follows the clinical risk management plan.",
  "## Scope",
  "The service is used by patients at home and read by their practice.",
  "## Hazard summary",
  "Three hazards remain open.",
  "## Related documents",
  "See the hazard log.",
]);

const SENT: SaveEntry[] = [
  keep(OPENED[0]),
  write("This report covers BP@Home, a fictional service for home blood pressure readings."),
  keep(OPENED[2]),
  keep(OPENED[3]),
  keep(OPENED[4]),
  write("Practices review readings each week."),
  keep(OPENED[5]),
  keep(OPENED[6]),
  keep(OPENED[7]),
  keep(OPENED[8]),
];

const LATEST = version([
  "## Introduction",
  "This report covers BP@Home, a fictional blood pressure service.",
  "It follows the clinical risk management plan.",
  "## Scope",
  "The service is used by patients at home and read by their practice.",
  "## Hazard summary",
  "Two hazards remain open, and one is closed.",
  "## Related documents",
]);

const CHANGES: SafetyDocumentChanges = {
  commits: [OKAFOR, PATEL],
  blocks: [null, null, null, null, null, null, 0, null],
  deleted: [
    { id: 6, commit: 0 },
    { id: 8, commit: 1 },
  ],
  unavailable: null,
};

/** The newer version's blocks, which the editor opens. */
export const SAMPLE_CONFLICT_BLOCKS = LATEST;

/** The comparison the editor lays over them. */
export const SAMPLE_CONFLICT: DocumentConflict = {
  stretches: compareVersions(OPENED, SENT, LATEST, CHANGES.blocks),
  changes: CHANGES,
};

/** The same document, long: many untouched parts round the changes. */
export const SAMPLE_LONG_CONFLICT_BLOCKS = version([
  ...LATEST.slice(0, 5).map((block) => block.text),
  ...Array.from(
    { length: 12 },
    (_, index) => `Fictional supporting paragraph ${String(index + 1)}, unchanged by anyone.`,
  ),
  ...LATEST.slice(5).map((block) => block.text),
]);

const LONG_OPENED = version([
  ...OPENED.slice(0, 5).map((block) => block.text),
  ...Array.from(
    { length: 12 },
    (_, index) => `Fictional supporting paragraph ${String(index + 1)}, unchanged by anyone.`,
  ),
  ...OPENED.slice(5).map((block) => block.text),
]);

/** A long conflict: the person's first change, then much unchanged, then Okafor's. */
export const SAMPLE_LONG_CONFLICT: DocumentConflict = {
  stretches: compareVersions(
    LONG_OPENED,
    [
      keep(LONG_OPENED[0]),
      write(
        "This report covers BP@Home, a fictional service for home blood pressure readings.",
      ),
      ...LONG_OPENED.slice(2).map(keep),
    ],
    SAMPLE_LONG_CONFLICT_BLOCKS,
    null,
  ),
  changes: { ...CHANGES, blocks: null, deleted: null, unavailable: "Turva cannot say." },
};

/**
 * The same document, where the person also changed the hazard summary
 * that Joseph Okafor changed: a clash, beside the person's other change.
 */
export const SAMPLE_CLASH_CONFLICT: DocumentConflict = {
  stretches: compareVersions(
    OPENED,
    [
      keep(OPENED[0]),
      write(
        "This report covers BP@Home, a fictional service for home blood pressure readings.",
      ),
      ...OPENED.slice(2, 6).map(keep),
      write("Three hazards remain open, and each has a named owner."),
      ...OPENED.slice(7).map(keep),
    ],
    LATEST,
    CHANGES.blocks,
  ),
  changes: CHANGES,
};

/**
 * Every kind of part a conflict shows, in one document, each apart from
 * the others by an unchanged heading, since changes that touch are one
 * clash. The person changed the introduction, deleted the contact, and
 * changed the hazard summary, which Joseph Okafor changed too, and the
 * sign-off's date, beside the sign-off's locked tabs, which Dr Anita
 * Patel changed outside Turva to add a second deployment. Dr Patel also
 * changed the review date, and Mr Okafor deleted the related documents.
 */
const EVERY_SIGN_OFF = '=== "Riverbank"\n\n    Signed for the fictional Riverbank deployment.';

const EVERY_OPENED = version(
  [
    "## Introduction",
    "This report covers BP@Home, a fictional blood pressure service.",
    "## Scope",
    "The service is used by patients at home and read by their practice.",
    "## Hazard summary",
    "Three hazards remain open.",
    "## Sign-off",
    EVERY_SIGN_OFF,
    "Signed on 1 December 2026.",
    "## Review",
    "Reviewed at the fictional safety board in March.",
    "## Contacts",
    "Questions go to the clinical safety officer.",
    "## Related documents",
    "See the hazard log.",
  ],
  [7],
);

const EVERY_LATEST = version(
  [
    "## Introduction",
    "This report covers BP@Home, a fictional blood pressure service.",
    "## Scope",
    "The service is used by patients at home and read by their practice.",
    "## Hazard summary",
    "Two hazards remain open, and one is closed.",
    "## Sign-off",
    `${EVERY_SIGN_OFF}\n\n=== "Hillside"\n\n    Signed for the fictional Hillside deployment.`,
    "Signed on 1 December 2026.",
    "## Review",
    "Reviewed at the fictional safety board in March and June.",
    "## Contacts",
    "Questions go to the clinical safety officer.",
    "## Related documents",
  ],
  [7],
);

const EVERY_CHANGES: SafetyDocumentChanges = {
  commits: [OKAFOR, PATEL],
  blocks: [null, null, null, null, null, 0, null, 1, null, null, 1, null, null, null],
  deleted: [
    { id: 5, commit: 0 },
    { id: 7, commit: 1 },
    { id: 10, commit: 1 },
    { id: 14, commit: 0 },
  ],
  unavailable: null,
};

/** The newer version's blocks for `SAMPLE_EVERY_PART`. */
export const SAMPLE_EVERY_PART_BLOCKS = EVERY_LATEST;

/** Every kind of part a conflict shows, in one fictional document. */
export const SAMPLE_EVERY_PART: DocumentConflict = {
  stretches: compareVersions(
    EVERY_OPENED,
    [
      keep(EVERY_OPENED[0]),
      write(
        "This report covers BP@Home, a fictional service for home blood pressure readings.",
      ),
      keep(EVERY_OPENED[2]),
      keep(EVERY_OPENED[3]),
      keep(EVERY_OPENED[4]),
      write("Three hazards remain open, and each has a named owner."),
      keep(EVERY_OPENED[6]),
      keep(EVERY_OPENED[7]),
      write("Signed on 2 December 2026, after the safety board."),
      ...EVERY_OPENED.slice(9, 12).map(keep),
      ...EVERY_OPENED.slice(13).map(keep),
    ],
    EVERY_LATEST,
    EVERY_CHANGES.blocks,
  ),
  changes: EVERY_CHANGES,
};

/** A part of either version of a clash. */
function side(text: string, locked = false): ClashSide {
  return { text, structure: structureOf(text), locked };
}

/**
 * Fictional clashes, each the newer version's parts and the person's, and,
 * where one side deleted the part, the text as it was opened.
 */
export const SAMPLE_CLASHES = {
  paragraph: {
    newer: [side("Two hazards remain open, and one is closed.")],
    mine: [side("Three hazards remain open, and each has a named owner.")],
    deleted: null,
  },
  table: {
    newer: [
      side(
        "| Hazard | Owner | Status |\n| --- | --- | --- |\n| Wrong reading shown | Dr Anita Patel | Open |\n| Reading not sent | Joseph Okafor | Closed |",
      ),
    ],
    mine: [
      side(
        "| Hazard | Owner | Status |\n| --- | --- | --- |\n| Wrong reading shown | Joseph Okafor | Open |\n| Reading not sent | Joseph Okafor | Open |",
      ),
    ],
    deleted: null,
  },
  // Somebody changed the locked tabs outside Turva while the person changed
  // the paragraph beside them: the person's version keeps the tabs as opened.
  locked: {
    newer: [
      side('=== "Clinic"\n\n    Readings are checked by the practice each week.', true),
      side("A practice nurse reads each one."),
    ],
    mine: [
      side('=== "Clinic"\n\n    Readings are checked by the practice each month.', true),
      side("A practice nurse reads each one the same day."),
    ],
    deleted: null,
  },
  youDeleted: {
    newer: [side("See the hazard log, and the practice's own procedures.")],
    mine: [],
    deleted: ["See the hazard log."],
  },
  theyDeleted: {
    newer: [],
    mine: [side("See the hazard log, and the clinical risk management plan.")],
    deleted: ["See the hazard log."],
  },
} satisfies Record<
  string,
  { newer: ClashSide[]; mine: ClashSide[]; deleted: DeletedParts | null }
>;

export { OKAFOR as SAMPLE_OKAFOR, PATEL as SAMPLE_PATEL };
