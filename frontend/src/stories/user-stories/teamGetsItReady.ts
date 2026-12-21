/**
 * The steps of the journey's story 11, "Preparing the DCB0160 document: record a new hazard".
 *
 * The demo file's Clinical Safety Officer (CSO) records a new hazard and
 * scores its risk. The file is Turva's made-up demo, BP@Home.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-a-hazard.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const HAZARD = "user-stories/cso-adds-a-hazard";

export const TEAM_GETS_IT_READY: readonly Step[] = [
  {
    title: "The safety file",
    caption:
      "The file's page leads to its documents, team, hazards, mitigations and audit trail.",
    image: `${HAZARD}/03-the-safety-file.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "The hazard log",
    caption:
      "The log lists every hazard in the file, with its risk before and after its controls.",
    image: `${HAZARD}/04-the-hazard-log.png`,
    highlight: { label: "Read the log" },
  },
  {
    title: "Record a new hazard",
    caption:
      "To add a hazard, the CSO presses Record a hazard, the button with a triangle and a plus beside the log's search and filter.",
    image: `${HAZARD}/05-press-record-hazard.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Describe the hazard",
    caption:
      "The CSO records what could go wrong, what causes it, what it does to the care pathway, and the harm a patient could come to.",
    image: `${HAZARD}/06-describe-it.png`,
    highlight: [
      { label: "1. Name the hazard" },
      { label: "2. Its cause" },
      { label: "3. Its effect" },
      { label: "4. The harm" },
    ],
  },
  {
    title: "Score its risk",
    caption:
      "The CSO chooses a severity and a likelihood, before and after the controls they expect. Turva works out each risk level from the two scores; nobody can enter one. Then the CSO presses Save hazard.",
    image: `${HAZARD}/07-score-its-risk.png`,
    highlight: [
      { label: "1. Severity before" },
      { label: "2. Likelihood before" },
      { label: "3. Severity after" },
      { label: "4. Likelihood after" },
      { label: "5. Press to save" },
    ],
  },
  {
    title: "Hazard saved",
    caption:
      "Turva saves the hazard as a new version of the file, in the CSO's name, with the next id. Mitigations are linked from here. To see it in the log, the CSO presses Hazards in the side bar.",
    image: `${HAZARD}/08-saved.png`,
    highlight: { label: "Press this", onWhite: true },
  },
  {
    title: "In the log",
    caption: "Back in the hazard log, the new hazard is listed with the rest.",
    image: `${HAZARD}/09-in-the-log.png`,
    highlight: { label: "The new hazard" },
  },
];
