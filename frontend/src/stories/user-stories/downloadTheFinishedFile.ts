/**
 * The steps of the journey's story 14, "Download the signed off DCB0160".
 *
 * The demo file's Clinical Safety Officer (CSO) downloads the safety file
 * as one PDF. Turva has no sign-off yet, so the PDF is a draft and says so.
 * The file is Turva's made-up demo, BP@Home.
 *
 * The images are taken by `e2e/user-stories/someone-downloads-the-file.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const FOLDER = "user-stories/someone-downloads-the-file";

export const DOWNLOAD_THE_FINISHED_FILE_STEPS: readonly Step[] = [
  {
    title: "The safety file",
    caption:
      "The CSO opens the safety file. Its last card offers the whole file as one PDF, to share with the people who decide on go-live.",
    image: `${FOLDER}/01-the-safety-file.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Download the draft",
    caption:
      "Turva builds the PDF from the version the page opened, and the browser saves it. A message under the title, and a line beneath the card, name the version it is fixed to.",
    image: `${FOLDER}/02-download-the-draft.png`,
    highlight: { label: "Read this" },
  },
  {
    title: "The cover page",
    caption:
      "The PDF's first page opens with the system's name, names the version and says plainly that it is a draft, not approval to deploy. Every page repeats the draft warning beside Turva's logo and wordmark. Nobody has signed the file off yet.",
    image: `${FOLDER}/03-the-cover-page.png`,
  },
];
