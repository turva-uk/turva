/**
 * The steps of the user story "CSO adds a mitigation".
 *
 * The demo file's Clinical Safety Officer (CSO) records a mitigation for a
 * hazard and finds it among the hazard's controls and in the file's
 * mitigations. The file is Turva's made-up demo, BP@Home.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-a-mitigation.spec.ts`;
 * the two name the same files. Every name in them is made up.
 */

import type { Step } from "./steps";

const FOLDER = "user-stories/cso-adds-a-mitigation";

export const CSO_ADDS_A_MITIGATION: readonly Step[] = [
  {
    title: "The hazard",
    caption:
      "HAZ-006: a patient with urgent symptoms waits, thinking somebody watches their readings. Its only control so far is a leaflet given at enrolment.",
    image: `${FOLDER}/01-the-hazard.png`,
  },
  {
    title: "Record a mitigation",
    caption:
      "The CSO records a new mitigation from the hazard's page, so the form opens already linked to HAZ-006.",
    image: `${FOLDER}/02-a-new-mitigation.png`,
  },
  {
    title: "Describe it",
    caption:
      "The CSO names the control, chooses its type, here technical, and records the evidence that it is in place and works. A new mitigation starts as proposed.",
    image: `${FOLDER}/03-describe-it.png`,
  },
  {
    title: "Saved",
    caption:
      "Turva saves the mitigation as a new version of the file, in the CSO's name, with the next id, MIT-008.",
    image: `${FOLDER}/04-saved.png`,
  },
  {
    title: "The hazard lists it",
    caption:
      "HAZ-006 now lists MIT-008 among its controls. Linking a control does not change the hazard's severity or likelihood: the CSO reviews those separately.",
    image: `${FOLDER}/05-the-hazard-lists-it.png`,
  },
  {
    title: "In the mitigations",
    caption: "The file's mitigations list it with the rest, with its control type and status.",
    image: `${FOLDER}/06-in-the-mitigations.png`,
  },
];
