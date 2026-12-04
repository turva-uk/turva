/**
 * The steps of the journey's story 3, "Someone signs in".
 *
 * Somebody who already has an account opens Turva, signs in with their
 * email address and password, and lands on their safety files.
 *
 * Each image is taken by `e2e/user-stories/someone-signs-in.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const FOLDER = "user-stories/someone-signs-in";

export const SIGN_IN: readonly Step[] = [
  {
    title: "The sign-in page",
    caption: "Opening Turva asks them to sign in.",
    image: `${FOLDER}/01-the-sign-in-page.png`,
    highlight: [{ label: "Complete" }, { label: "Complete" }],
  },
  {
    title: "Enter your details",
    caption: "They enter the email address and password they registered with.",
    image: `${FOLDER}/02-enter-your-details.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Your safety files",
    caption: "Turva opens their safety files, listing the ones they can work on.",
    image: `${FOLDER}/03-your-safety-files.png`,
  },
];
