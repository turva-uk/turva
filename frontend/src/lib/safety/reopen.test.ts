/**
 * Settling a hazard's or mitigation's form on a newer version after a
 * refused save (#260): each field compared across the opened version, the
 * draft and the newer version.
 */

import { describe, expect, it } from "vitest";

import type { RecordChanges, SavedChange } from "@/api/types";

import {
  changedSinceText,
  HAZARD_FORM_FIELDS,
  MITIGATION_FORM_FIELDS,
  narrativeChangedBy,
  reopenedMessage,
  settleFields,
} from "./reopen";
import type { HazardDraft, MitigationDraft } from "./types";

const first: SavedChange = {
  short_sha: "11111111",
  subject: "feat(HAZ-001): update hazard - Fictional delayed review",
  author_name: "Sam Okafor",
  author_email: "s.okafor@riverbank.example.nhs.uk",
  committed_at: "2026-12-14T10:30:00Z",
  by_you: false,
};
const second: SavedChange = { ...first, short_sha: "22222222", author_name: "Jo Price" };

function changes(overrides: Partial<RecordChanges> = {}): RecordChanges {
  return {
    commits: [first, second],
    blocks: [null],
    deleted: [],
    unavailable: null,
    fields: {},
    ...overrides,
  };
}

const opened: HazardDraft = {
  title: "Fictional delayed review",
  status: "open",
  owner: "a.patel@riverbank.example.nhs.uk",
  cause: "Batch review",
  effect: "Delayed care",
  harm: "Avoidable harm",
  initial: { severity: 4, likelihood: 3 },
  residual: { severity: 4, likelihood: 1 },
  justification: "Daily review",
  body: "Fictional narrative.",
};

describe("settleFields", () => {
  it("takes a field only they changed, and names the save that changed it", () => {
    const newer = { ...opened, cause: "Overnight batch review" };

    const settled = settleFields(
      HAZARD_FORM_FIELDS,
      opened,
      opened,
      newer,
      changes({ fields: { cause: 1 } }),
    );

    expect(settled.value.cause).toBe("Overnight batch review");
    expect(settled.settlements).toEqual([{ field: "cause", kind: "theirs", by: second }]);
  });

  it("keeps a field only the person changed, saying nothing about it", () => {
    const draft = { ...opened, harm: "A fictional harm, reworded" };

    const settled = settleFields(HAZARD_FORM_FIELDS, opened, draft, opened, changes());

    expect(settled.value.harm).toBe("A fictional harm, reworded");
    expect(settled.settlements).toEqual([]);
  });

  it("makes a field both changed differently a clash, keeping the draft until one is picked", () => {
    const draft = { ...opened, initial: { severity: 4, likelihood: 1 } } satisfies HazardDraft;
    const newer = { ...opened, initial: { severity: 5, likelihood: 3 } } satisfies HazardDraft;

    const settled = settleFields(
      HAZARD_FORM_FIELDS,
      opened,
      draft,
      newer,
      changes({ fields: { initial: 0 } }),
    );

    expect(settled.value.initial).toEqual({ severity: 4, likelihood: 1 });
    expect(settled.settlements).toEqual([
      {
        field: "initial",
        kind: "clash",
        mine: { severity: 4, likelihood: 1 },
        theirs: { severity: 5, likelihood: 3 },
        by: first,
      },
    ]);
  });

  it("says nothing where both made the same change", () => {
    const same = { ...opened, title: "Fictional review delayed overnight" };

    const settled = settleFields(HAZARD_FORM_FIELDS, opened, same, same, changes());

    expect(settled.value).toEqual(same);
    expect(settled.settlements).toEqual([]);
  });

  it("compares scores by value, not by how the object was built", () => {
    const newer = { ...opened, residual: { likelihood: 1, severity: 4 } } satisfies HazardDraft;

    expect(
      settleFields(HAZARD_FORM_FIELDS, opened, opened, newer, changes()).settlements,
    ).toEqual([]);
  });

  it("names nobody where the server could not say who changed a field", () => {
    const newer = { ...opened, effect: "Care is delayed overnight" };

    const settled = settleFields(
      HAZARD_FORM_FIELDS,
      opened,
      opened,
      newer,
      changes({ fields: null, unavailable: "Too many saves." }),
    );

    expect(settled.settlements).toEqual([{ field: "effect", kind: "theirs", by: null }]);
  });

  it("settles a mitigation's linked hazards as a list, in order", () => {
    const mitigation: MitigationDraft = {
      title: "Fictional alert",
      status: "proposed",
      owner: "a.patel@riverbank.example.nhs.uk",
      control_type: "technical",
      hazards: ["HAZ-001"],
      evidence: "",
      body: "",
    };
    const draft = { ...mitigation, hazards: ["HAZ-001", "HAZ-002"] };
    const newer = { ...mitigation, hazards: ["HAZ-001", "HAZ-003"] };

    const settled = settleFields(
      MITIGATION_FORM_FIELDS,
      mitigation,
      draft,
      newer,
      changes({ fields: { hazards: 0 } }),
    );

    expect(settled.settlements).toEqual([
      {
        field: "hazards",
        kind: "clash",
        mine: ["HAZ-001", "HAZ-002"],
        theirs: ["HAZ-001", "HAZ-003"],
        by: first,
      },
    ]);
  });
});

describe("narrativeChangedBy", () => {
  it("names the latest save that changed or removed a part", () => {
    expect(
      narrativeChangedBy(changes({ blocks: [0, null], deleted: [{ id: 2, commit: 1 }] })),
    ).toBe(second);
    expect(narrativeChangedBy(changes({ blocks: [null, 0] }))).toBe(first);
  });

  it("names nobody where Turva could not say", () => {
    expect(narrativeChangedBy(changes({ blocks: null, deleted: null }))).toBeNull();
  });
});

describe("the words", () => {
  it("says who changed a field and when, or that Turva could not say", () => {
    expect(changedSinceText("Cause", first)).toMatch(
      /^Cause: changed by Sam Okafor on 14 Dec 2026, .*, after you opened the form\. The form shows their version\.$/,
    );
    expect(changedSinceText("Cause", null)).toBe(
      "Cause: changed in a newer save after you opened the form. The form shows the newer version.",
    );
  });

  it("says you, not your own name, for a field you saved elsewhere", () => {
    expect(changedSinceText("Cause", { ...first, by_you: true })).toMatch(
      /^Cause: you saved a change to it elsewhere on 14 Dec 2026, .*, after you opened the form\. The form shows that version\.$/,
    );
  });

  it("names nobody in the title, which is right whoever saved", () => {
    expect(reopenedMessage(true).title).toBe(
      "A newer version was saved while you were editing",
    );
    expect(reopenedMessage(true).description).not.toContain("their version");
  });

  it("asks for a choice only when there is one to make", () => {
    expect(reopenedMessage(true).description).toContain("choose which to keep");
    expect(reopenedMessage(false).description).not.toContain("choose");
    expect(reopenedMessage(false).description).toContain("Nothing has been saved yet.");
  });
});
