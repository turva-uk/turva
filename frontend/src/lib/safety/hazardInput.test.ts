import { describe, expect, it } from "vitest";

import type { Hazard } from "@/api/types";

import { SAMPLE_CANDIDATE } from "@/test/safetyFile";

import {
  blankHazard,
  hazardDraftFrom,
  hazardFromSupplierRow,
  hazardInputFrom,
  hazardProblems,
  raisedScores,
} from "./hazardInput";
import { isRiskScore, RISK_SCORES } from "./risk";

const HAZARD: Hazard = {
  id: "HAZ-001",
  title: "Allergy not shown on the prescribing screen",
  status: "open",
  owner: "cso@example.nhs.uk",
  created: "2026-11-01",
  updated: "2026-11-02",
  initial: { severity: 4, likelihood: 3, risk_level: 3, risk_label: "Undesirable" },
  residual: {
    severity: 3,
    likelihood: 2,
    risk_level: 2,
    risk_label: "Acceptable if cost of reduction exceeds benefit",
  },
  cause: "The allergy panel loads after the screen.",
  effect: "A prescriber does not see the allergy.",
  harm: "An allergic reaction.",
  justification: "",
  mitigations: ["MIT-001"],
  requires_elimination: true,
  body: "Fictional test only.",
};

describe("blankHazard", () => {
  it("starts open with the owner given, without assuming clinical scores", () => {
    const blank = blankHazard("cso@example.nhs.uk");

    expect(blank.status).toBe("open");
    expect(blank.owner).toBe("cso@example.nhs.uk");
    expect(blank.initial).toEqual({ severity: null, likelihood: null });
    expect(blank.residual).toEqual({ severity: null, likelihood: null });
  });

  it("has nothing to say about risk level", () => {
    expect(JSON.stringify(blankHazard())).not.toMatch(/risk_/);
  });
});

describe("raisedScores", () => {
  it("names each residual score above its initial one", () => {
    expect(
      raisedScores({ severity: 2, likelihood: 2 }, { severity: 3, likelihood: 3 }),
    ).toEqual(["severity", "likelihood"]);
    expect(
      raisedScores({ severity: 2, likelihood: 4 }, { severity: 2, likelihood: 5 }),
    ).toEqual(["likelihood"]);
  });

  it("names none when the residual is equal or lower, or not chosen yet", () => {
    expect(
      raisedScores({ severity: 4, likelihood: 3 }, { severity: 4, likelihood: 1 }),
    ).toEqual([]);
    expect(
      raisedScores({ severity: null, likelihood: 1 }, { severity: 5, likelihood: null }),
    ).toEqual([]);
  });
});

describe("hazardFromSupplierRow", () => {
  const ROW = {
    ...SAMPLE_CANDIDATE,
    title: "  Wrong patient\n record shown ",
    effect: "A clinician reads another patient's results.",
    harm: "Treatment based on the wrong results.",
    controls: "NHS number shown on every screen.\n\n  Banner turns amber on a mismatch.  ",
  };

  it("fills in the supplier's words for the CSO to check, with the owner given", () => {
    const draft = hazardFromSupplierRow(ROW, "cso@example.nhs.uk");

    expect(draft).toMatchObject({
      title: "Wrong patient record shown",
      status: "open",
      owner: "cso@example.nhs.uk",
      cause: "A fault in the calculation library.",
      effect: "A clinician reads another patient's results.",
      harm: "Treatment based on the wrong results.",
      justification: "",
    });
  });

  it("takes the hazard only, leaving the supplier's reference and controls behind", () => {
    const draft = hazardFromSupplierRow(ROW);

    expect(draft.body).toBe("");
    expect(JSON.stringify(draft)).not.toMatch(/dGC-49|NHS number|Banner turns amber/);
  });

  it("never carries the supplier's scores over, however they scored it", () => {
    const draft = hazardFromSupplierRow(ROW);

    expect(ROW.supplier_assessment).toEqual({ severity: 4, likelihood: 1 });
    expect(draft.initial).toEqual({ severity: null, likelihood: null });
    expect(draft.residual).toEqual({ severity: null, likelihood: null });
  });
});

describe("hazardDraftFrom", () => {
  it("opens an unassessed residual as two empty boxes, with no level", () => {
    const draft = hazardDraftFrom({ ...HAZARD, residual: null });

    expect(draft.residual).toEqual({ severity: null, likelihood: null });
  });

  it("keeps a null residual null in the write input", () => {
    expect(hazardInputFrom({ ...HAZARD, residual: null }).residual).toBeNull();
  });
});

describe("hazardInputFrom", () => {
  it("keeps the hazard's words, owner and scores", () => {
    const input = hazardInputFrom(HAZARD);

    expect(input).toMatchObject({
      title: HAZARD.title,
      owner: HAZARD.owner,
      cause: HAZARD.cause,
      effect: HAZARD.effect,
      harm: HAZARD.harm,
      initial: { severity: 4, likelihood: 3 },
      residual: { severity: 3, likelihood: 2 },
    });
    // The narrative is sent as its parts, never as its stored text.
    expect(input).not.toHaveProperty("body");
  });

  it("drops the risk level and label the hazard carries", () => {
    const input = hazardInputFrom(HAZARD);

    expect(input.initial).toEqual({ severity: 4, likelihood: 3 });
    expect(input.residual).toEqual({ severity: 3, likelihood: 2 });
    expect(JSON.stringify(input)).not.toMatch(/risk_level|risk_label/);
  });

  it("leaves out the fields Turva's API will not take on a write", () => {
    const input = hazardInputFrom(HAZARD);

    // The server refuses unknown fields. These are read-only there.
    for (const field of ["id", "created", "updated", "mitigations", "requires_elimination"]) {
      expect(input).not.toHaveProperty(field);
    }
  });

  it("refuses a status Turva does not know, rather than sending another", () => {
    expect(() => hazardInputFrom({ ...HAZARD, status: "pending" })).toThrow(/status/);
  });

  it("refuses a score off the matrix", () => {
    const off = { ...HAZARD.initial, severity: 6 };

    expect(() => hazardInputFrom({ ...HAZARD, initial: off })).toThrow(/initial/);
  });
});

describe("hazardProblems", () => {
  const valid = hazardDraftFrom(HAZARD);

  it("finds nothing wrong with a valid hazard", () => {
    expect(hazardProblems(valid)).toEqual([]);
  });

  it("requires the initial scores, and lets an open hazard wait for its residual (layout rule 14)", () => {
    expect(hazardProblems({ ...blankHazard(), title: "Fictional draft" })).toEqual([
      "Choose the initial severity.",
      "Choose the initial likelihood.",
    ]);
    expect(
      hazardProblems({ ...valid, residual: { severity: null, likelihood: null } }),
    ).toEqual([]);
  });

  it("refuses a residual half chosen", () => {
    expect(hazardProblems({ ...valid, residual: { severity: 2, likelihood: null } })).toEqual([
      "Choose the residual likelihood.",
    ]);
  });

  it.each(["closed", "transferred"] as const)(
    "refuses a %s hazard with no residual assessment (layout rule 14)",
    (status) => {
      const problems = hazardProblems({
        ...valid,
        status,
        justification: "Fictional reason.",
        residual: { severity: null, likelihood: null },
      });

      expect(problems).toEqual([
        `Assess the residual risk before the hazard is ${status}: choose the residual severity and likelihood.`,
      ]);
    },
  );

  it("asks for a title", () => {
    expect(hazardProblems({ ...valid, title: "  " })).toEqual(["Give the hazard a title."]);
  });

  it("asks why a residual severity is above the initial one (layout rule 6)", () => {
    const raised = { ...valid, residual: { severity: 5, likelihood: 2 } as const };

    expect(hazardProblems({ ...raised, justification: " " })).toEqual([
      "Your residual severity is higher than your initial severity. Say why in the risk justification, or swap the scores if they are the wrong way round.",
    ]);
    expect(hazardProblems({ ...raised, justification: "The alert adds to fatigue." })).toEqual(
      [],
    );
  });

  it("asks why a residual likelihood is above the initial one (layout rule 6)", () => {
    const raised = {
      ...valid,
      residual: { severity: 3, likelihood: 4 } as const,
      justification: "",
    };

    expect(hazardProblems(raised)).toEqual([
      "Your residual likelihood is higher than your initial likelihood. Say why in the risk justification, or swap the scores if they are the wrong way round.",
    ]);
  });

  it("asks once when both residual scores are higher", () => {
    const raised = {
      ...valid,
      residual: { severity: 5, likelihood: 5 } as const,
      justification: "",
    };

    expect(hazardProblems(raised)).toEqual([
      "Your residual severity and likelihood are higher than your initial ones. Say why in the risk justification, or swap the scores if they are the wrong way round.",
    ]);
  });

  it("asks a closed hazard for a justification (layout rule 7)", () => {
    const problems = hazardProblems({ ...valid, status: "closed", justification: "" });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/justification/);
    expect(hazardProblems({ ...valid, status: "closed", justification: "Removed." })).toEqual(
      [],
    );
  });
});

describe("RISK_SCORES", () => {
  it("is the five scores of the matrix, and nothing else is one", () => {
    expect(RISK_SCORES).toEqual([1, 2, 3, 4, 5]);
    expect([0, 1, 5, 6, 2.5].map(isRiskScore)).toEqual([false, true, true, false, false]);
    expect([null, undefined, "3", true, NaN, Infinity].map(isRiskScore)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});
