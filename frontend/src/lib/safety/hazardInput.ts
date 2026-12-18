/**
 * A hazard as a form edits it: a new one, one read from the file, and
 * Turva's layout rules 6 and 7 as an officer would hear them.
 *
 * Kept apart from `HazardForm` so the component file exports only the
 * component, and so a page can start a form without importing its UI.
 *
 * A `HazardInput` has no risk level. `hazardInputFrom` reads a hazard
 * that carries one and leaves it behind, so a level read from the file
 * can never be sent back as if somebody had chosen it.
 */

import { isRiskScore } from "./risk";
import type {
  Assessment,
  AssessmentInput,
  ExtractionCandidate,
  Hazard,
  HazardDraft,
  HazardInput,
} from "./types";
import { isHazardStatus } from "./types";

/** What a new hazard starts as. */
export function blankHazard(owner = ""): HazardDraft {
  return {
    title: "",
    status: "open",
    owner,
    cause: "",
    effect: "",
    harm: "",
    initial: { severity: null, likelihood: null },
    residual: { severity: null, likelihood: null },
    justification: "",
    body: "",
  };
}

/** The parts of a supplier's row a new hazard is drafted from: the hazard itself. */
type SupplierHazard = Pick<ExtractionCandidate, "title" | "cause" | "effect" | "harm">;

/**
 * A new hazard drafted from a supplier's row: the supplier's hazard as
 * Turva read it, for the CSO to check and correct before saving.
 *
 * Only the hazard is taken: its title, cause, effect and harm. The
 * supplier's controls are not, since Turva ingests hazards only, and the
 * narrative starts empty. The scores start empty too: the supplier's are
 * shown beside the form for comparison and never carried over (ADR 0010,
 * rejected case 9).
 */
export function hazardFromSupplierRow(row: SupplierHazard, owner = ""): HazardDraft {
  return {
    ...blankHazard(owner),
    title: row.title.replace(/\s+/g, " ").trim(),
    cause: row.cause.trim(),
    effect: row.effect.trim(),
    harm: row.harm.trim(),
  };
}

/** Severity and likelihood only: the level stays behind. */
function scoresOf(assessment: Assessment, which: string): AssessmentInput {
  const { severity, likelihood } = assessment;

  if (!isRiskScore(severity) || !isRiskScore(likelihood)) {
    throw new Error(`The ${which} assessment is not on the 5 by 5 matrix.`);
  }

  return { severity, likelihood };
}

/**
 * A hazard as the form edits it.
 *
 * @throws Error if the file holds a status or score Turva's API would not
 *   accept back, rather than quietly sending a different one.
 */
export function hazardInputFrom(hazard: Hazard): HazardInput {
  if (!isHazardStatus(hazard.status)) {
    throw new Error(`${hazard.id} has a status Turva does not know: ${hazard.status}.`);
  }

  return {
    title: hazard.title,
    status: hazard.status,
    owner: hazard.owner,
    cause: hazard.cause,
    effect: hazard.effect,
    harm: hazard.harm,
    initial: scoresOf(hazard.initial, "initial"),
    residual: hazard.residual === null ? null : scoresOf(hazard.residual, "residual"),
    justification: hazard.justification,
  };
}

/**
 * A hazard as the form opens it: an unassessed residual becomes two empty
 * boxes, so the officer can choose the scores when the mitigations are in.
 */
export function hazardDraftFrom(hazard: Hazard): HazardDraft {
  const input = hazardInputFrom(hazard);

  return {
    ...input,
    residual: input.residual ?? { severity: null, likelihood: null },
    body: hazard.body,
  };
}

/** A pair of scores, chosen or not yet, or no assessment at all. */
type Scores = { severity: number | null; likelihood: number | null } | null;

/** No score chosen in either box: the assessment has not been made. */
export function isUnassessed(scores: Scores): boolean {
  return scores === null || (scores.severity === null && scores.likelihood === null);
}

/** A status that closes or hands on a hazard, so its residual risk must be assessed (layout rule 14). */
export function needsResidual(status: string): boolean {
  return status === "closed" || status === "transferred";
}

/**
 * Which residual scores are higher than their initial ones, in the order
 * severity, likelihood. A plain comparison of the numbers, never a risk
 * level. Layout rule 6 allows a higher residual only with a justification:
 * a control can make a hazard worse, and that is the CSO's judgement.
 */
export function raisedScores(initial: Scores, residual: Scores): ("severity" | "likelihood")[] {
  return (["severity", "likelihood"] as const).filter((score) => {
    const before = initial?.[score];
    const after = residual?.[score];

    return isRiskScore(before) && isRiskScore(after) && after > before;
  });
}

/** What to say about higher residual scores, such as "Your residual severity is higher than your initial severity." */
export function raisedText(raised: ("severity" | "likelihood")[]): string {
  return raised.length === 2
    ? "Your residual severity and likelihood are higher than your initial ones."
    : `Your residual ${raised[0] ?? "score"} is higher than your initial ${raised[0] ?? "score"}.`;
}

/** Turva's layout rules 6 and 7, as the officer would hear them. */
export function hazardProblems(input: HazardDraft): string[] {
  const problems: string[] = [];

  if (!input.title.trim()) problems.push("Give the hazard a title.");

  for (const score of ["severity", "likelihood"] as const) {
    if (!isRiskScore(input.initial[score])) problems.push(`Choose the initial ${score}.`);
  }

  // Layout rule 14. The residual may wait while the hazard is open, but
  // never half chosen, and never on a closed or transferred hazard.
  if (isUnassessed(input.residual)) {
    if (needsResidual(input.status))
      problems.push(
        `Assess the residual risk before the hazard is ${input.status}: choose the residual severity and likelihood.`,
      );
  } else {
    for (const score of ["severity", "likelihood"] as const) {
      if (!isRiskScore(input.residual[score])) problems.push(`Choose the residual ${score}.`);
    }
  }

  const raised = raisedScores(input.initial, input.residual);
  if (raised.length > 0 && !input.justification.trim()) {
    problems.push(
      `${raisedText(raised)} Say why in the risk justification, or swap the scores if they are the wrong way round.`,
    );
  }

  if (input.status === "closed" && !input.justification.trim()) {
    problems.push(
      "A closed hazard needs a justification. Hazards are never deleted, only closed with a reason.",
    );
  }

  return problems;
}
