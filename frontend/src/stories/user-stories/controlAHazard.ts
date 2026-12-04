/**
 * The steps of the journey's story 12, "Preparing the DCB0160 document: control a hazard".
 *
 * The demo file's Clinical Safety Officer (CSO) opens a hazard already in
 * the log, whose only control is a leaflet, and records a mitigation for
 * it. The file is Turva's made-up demo, BP@Home.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-a-mitigation.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const MITIGATION = "user-stories/cso-adds-a-mitigation";

export const CONTROL_A_HAZARD: readonly Step[] = [
  {
    title: "Your safety files",
    caption: "Signing in lands the CSO on their safety files. They open the file.",
    image: `${MITIGATION}/01-your-safety-files.png`,
    highlight: { label: "Open this" },
  },
  {
    title: "The safety file",
    caption: "The file's page leads to its parts. The CSO opens its hazards.",
    image: `${MITIGATION}/02-the-safety-file.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "The hazard log",
    caption:
      "In the hazard log, the CSO chooses a hazard whose only control so far is a leaflet.",
    image: `${MITIGATION}/03-the-hazard-log.png`,
    highlight: { label: "Open this" },
  },
  {
    title: "A hazard to control",
    caption:
      "The CSO opens a hazard already in the log, where a patient with urgent symptoms waits, thinking somebody watches their readings. Its only control so far is a leaflet given at enrolment, so the CSO is going to add a mitigation for it.",
    image: `${MITIGATION}/04-the-hazard.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Record a mitigation",
    caption:
      "The CSO records a new mitigation from the hazard's page, so the form opens already linked to it.",
    image: `${MITIGATION}/05-a-new-mitigation.png`,
    highlight: { label: "Already linked to the hazard" },
  },
  {
    title: "Describe the mitigation",
    caption:
      "The CSO names the control, chooses its type, here technical, and records the evidence that it is in place and works. A new mitigation starts as proposed.",
    image: `${MITIGATION}/06-describe-it.png`,
    highlight: [
      { label: "1. Name the control" },
      { label: "2. Its type" },
      { label: "3. The evidence" },
      { label: "4. Press to save" },
    ],
  },
  {
    title: "Mitigation saved",
    caption:
      "Turva saves the mitigation as a new version of the file, in the CSO's name, with the next id. To see it from the hazard's side, the CSO opens the hazard from its linked hazards.",
    image: `${MITIGATION}/07-saved.png`,
    highlight: { label: "Open this" },
  },
  {
    title: "The hazard lists it",
    caption:
      "The hazard now lists the mitigation among its controls. Linking a control does not change the hazard's severity or likelihood: the CSO reviews those separately. To see all the file's mitigations, the CSO goes back to the file from the side bar.",
    image: `${MITIGATION}/08-the-hazard-lists-it.png`,
    highlight: [
      { label: "1. The new control" },
      { label: "2. Then press the file", onWhite: true },
    ],
  },
  {
    title: "Back to the safety file",
    caption: "On the file's page, the CSO opens its mitigations.",
    image: `${MITIGATION}/09-back-to-the-file.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "In the mitigations",
    caption: "The file's mitigations list it with the rest, with its control type and status.",
    image: `${MITIGATION}/10-in-the-mitigations.png`,
    highlight: { label: "The new mitigation" },
  },
];
