/**
 * The steps of the user story "CSO adds a hazard".
 *
 * The demo file's Clinical Safety Officer (CSO) opens its hazard log, adds
 * a hazard with its cause, effect and harm, scores its risk before and
 * after its controls, saves it, and finds it in the log. The file is
 * Turva's made-up demo, BP@Home.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-a-hazard.spec.ts`; the
 * two name the same files. Every name in them is made up.
 */

import type { Step } from "./steps";

const FOLDER = "user-stories/cso-adds-a-hazard";

export const CSO_ADDS_A_HAZARD: readonly Step[] = [
  {
    title: "Sign in",
    caption: "The CSO of Riverbank Health Federation signs in to Turva.",
    image: `${FOLDER}/01-sign-in.png`,
  },
  {
    title: "Your safety files",
    caption: "Safety files lists the files the CSO can open. Here there is one, for BP@Home.",
    image: `${FOLDER}/02-safety-files.png`,
  },
  {
    title: "The safety file",
    caption:
      "The file's page leads to its documents, team, hazards, mitigations and audit trail.",
    image: `${FOLDER}/03-the-safety-file.png`,
  },
  {
    title: "The hazard log",
    caption:
      "The log lists every hazard in the file, with its risk before and after its controls.",
    image: `${FOLDER}/04-the-hazard-log.png`,
  },
  {
    title: "Describe the hazard",
    caption:
      "The CSO records what could go wrong, what causes it, what it does to the care pathway, and the harm a patient could come to.",
    image: `${FOLDER}/05-describe-it.png`,
  },
  {
    title: "Score its risk",
    caption:
      "The CSO chooses a severity and a likelihood, before and after the controls they expect. Turva works out each risk level from the two scores; nobody can enter one.",
    image: `${FOLDER}/06-score-its-risk.png`,
  },
  {
    title: "Saved",
    caption:
      "Turva saves the hazard as a new version of the file, in the CSO's name, with the next id. Mitigations are linked from here.",
    image: `${FOLDER}/07-saved.png`,
  },
  {
    title: "In the log",
    caption: "Back in the hazard log, the new hazard is listed with the rest.",
    image: `${FOLDER}/08-in-the-log.png`,
  },
];
