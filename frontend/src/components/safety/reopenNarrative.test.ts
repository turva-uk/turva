/**
 * A narrative reopened on a newer version after a refused save (#260):
 * the person's parts carried over as a document's are, or nothing to
 * carry when they did not change it.
 */

import { describe, expect, it } from "vitest";

import type { NarrativeParts, RecordChanges } from "@/api/types";
import { opened } from "@/components/markdown-editor/sampleDocument";
import { structureOf } from "@/components/markdown-editor/structure";

import { reopenNarrative } from "./reopenNarrative";

const before: NarrativeParts = {
  blocks: [opened(0, "First fictional part."), opened(1, "Second fictional part.")],
  unavailable: null,
};
const changes: RecordChanges = {
  commits: [
    {
      short_sha: "11111111",
      subject: "feat(HAZ-001): update hazard - Fictional delayed review",
      author_name: "Sam Okafor",
      author_email: "s.okafor@riverbank.example.nhs.uk",
      committed_at: "2026-12-14T10:30:00Z",
      by_you: false,
    },
  ],
  blocks: [null, 0],
  deleted: [{ id: 1, commit: 0 }],
  unavailable: null,
  fields: {},
};
const newer: NarrativeParts = {
  blocks: [
    opened(0, "First fictional part."),
    opened(1, "Their second part.", { sha256: "fictional hash theirs" }),
  ],
  unavailable: null,
};

function written(text: string) {
  return { text, structure: structureOf(text) };
}

describe("reopenNarrative", () => {
  it("carries nothing over when the person sent no narrative", () => {
    expect(reopenNarrative(before, undefined, newer, changes)).toBeUndefined();
  });

  it("makes a part both changed a clash, named with their save", () => {
    const sent = [{ kept: 0, hash: "fictional hash 0" }, written("My second part.")];

    const conflict = reopenNarrative(before, sent, newer, changes);

    expect(conflict?.changes).toBe(changes);
    expect(conflict?.stretches.map((stretch) => stretch.kind)).toContain("clash");
  });

  it("refuses a newer narrative Turva cannot open for editing", () => {
    const sent = [{ kept: 0, hash: "fictional hash 0" }, written("My second part.")];

    expect(() =>
      reopenNarrative(
        before,
        sent,
        { blocks: null, unavailable: "This narrative has a part Turva cannot read." },
        changes,
      ),
    ).toThrow("This narrative has a part Turva cannot read.");
  });
});
