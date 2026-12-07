/**
 * The steps of the journey's story 9, "The CSO uploads the supplier's
 * DCB0129".
 *
 * The demo file's Clinical Safety Officer (CSO) opens the upload from the
 * safety file and uploads the supplier's Word copy, after Turva refuses an
 * old binary Word document. The file is Turva's made-up demo, BP@Home.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-the-suppliers-dcb0129.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const UPLOAD = "user-stories/cso-adds-the-suppliers-dcb0129";

export const UPLOAD_THE_DCB0129_STEPS: readonly Step[] = [
  {
    title: "The safety file",
    caption:
      "The CSO opens the safety file the supplier's document belongs to. It has no supplier documents yet, so its card offers the upload straight away. Turva keeps the manufacturer's own safety case apart from the file's hazard log.",
    image: `${UPLOAD}/01-the-safety-file.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Say whose document it is",
    caption:
      "The CSO says whose document it is, which version, and why it belongs in this file, confirms it holds no patient data, and chooses the file.",
    image: `${UPLOAD}/02-describe-it.png`,
    highlight: [{ label: "Fill these in" }, {}, {}, {}],
  },
  {
    title: "An old Word document is refused",
    caption:
      "Turva reads the file's bytes, not its name. This one is an old binary Word document with a .docx name, so Turva refuses it, says why, and keeps everything else the CSO entered.",
    image: `${UPLOAD}/03-refused.png`,
    highlight: { label: "Read this" },
  },
  {
    title: "Kept as received",
    caption:
      "With the supplier's real Word copy chosen, Turva keeps the document privately, exactly as received, and records its checksum, who uploaded it and when. The supplier's details are the document's own claims.",
    image: `${UPLOAD}/04-kept-as-received.png`,
    highlight: { label: "The original, as received" },
  },
  {
    title: "In the audit trail",
    caption:
      "The upload is a new entry in the file's audit trail, attributed to the CSO who made it, like every other change to the file.",
    image: `${UPLOAD}/05-in-the-audit-trail.png`,
    highlight: { label: "The upload" },
  },
];
