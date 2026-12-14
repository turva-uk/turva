/**
 * The steps of the journey's story 10, "CSO reads over import from DCB0129".
 *
 * Turva reads the hazard table in the supplier's DCB0129 without AI or text
 * recognition, and the CSO decides each row beside the supplier's own words
 * before anything enters the hazard log (TH-010 in SAFETY.md). The file is
 * Turva's made-up demo, BP@Home.
 *
 * Each image is taken by `e2e/user-stories/cso-checks-what-turva-read.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const READ = "user-stories/cso-checks-what-turva-read";

export const CHECK_WHAT_TURVA_READ_STEPS: readonly Step[] = [
  {
    title: "Your safety files",
    caption:
      "Signing in lands the CSO on their safety files. They open the one the supplier's document belongs to.",
    image: `${READ}/01-your-safety-files.png`,
    highlight: { label: "Open this" },
  },
  {
    title: "The supplier's document",
    caption:
      "In its supplier documents, the CSO opens the DCB0129 uploaded in story 9, and asks Turva to extract its hazard table.",
    image: `${READ}/02-the-suppliers-document.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Field names extraction",
    caption:
      "Turva reads the table without AI or text recognition, and guesses which of the supplier's columns feeds each field from the headings. The CSO corrects any it got wrong before recording the reading.",
    image: `${READ}/03-which-column-is-which.png`,
    highlight: { label: "Check these" },
  },
  {
    title: "Supplier extractions",
    caption:
      "Turva lists every row it read from the supplier's table, and the one it could not. Each waits for the CSO's decision.",
    image: `${READ}/04-what-turva-found.png`,
    highlight: { label: "Every row is here" },
  },
  {
    title: "Each row beside its source",
    caption:
      "Each field sits on one line with the supplier's cell it came from, so the CSO can compare them across, and a dropped or changed word shows. Any supplier column Turva does not use is listed too.",
    image: `${READ}/05-beside-its-source.png`,
    highlight: { label: "The supplier's words beside Turva's" },
  },
  {
    title: "Add it, in the CSO's words",
    caption:
      "The CSO adds the hazard under their own title and scores it for this deployment. The supplier's scores sit above the empty boxes, read only, for comparison. Nothing is carried over, and Turva works out the risk level.",
    image: `${READ}/06-in-the-csos-words.png`,
    highlight: [
      { label: "The CSO's own scores" },
      {},
      { label: "The supplier's, for comparison" },
    ],
  },
  {
    title: "Leave one out, with a reason",
    caption:
      "A hazard that does not apply to this deployment is left out, but only with a reason. The supplier's row stays in the file.",
    image: `${READ}/07-leave-one-out.png`,
    highlight: { label: "Say why" },
  },
  {
    title: "The row Turva could not read",
    caption:
      "Turva keeps the row it could not read and says why. The CSO checks it in the supplier's document and leaves it out, with a reason.",
    image: `${READ}/08-the-row-turva-could-not-read.png`,
    highlight: { label: "What the CSO checked" },
  },
  {
    title: "Reviewed",
    caption:
      "Every row now has a decision. Turva says so, and that this does not prove it found every hazard in the document.",
    image: `${READ}/09-reviewed.png`,
    highlight: { label: "Review complete" },
  },
  {
    title: "In the hazard log",
    caption:
      "The hazard the CSO added is in the log, scored for this deployment, and names the supplier's row it came from.",
    image: `${READ}/10-in-the-hazard-log.png`,
    highlight: { label: "From the supplier" },
  },
];
