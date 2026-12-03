/**
 * The steps of the user story "CSO getting started".
 *
 * A Clinical Safety Officer (CSO) comes to Turva for the first time: they
 * create an account, confirm their email address, declare themselves a
 * CSO on their profile, and create their first safety file.
 *
 * Each image is taken by `e2e/user-stories/cso-getting-started.spec.ts`;
 * the two name the same files. Every name in them is made up.
 */

import type { Step } from "./steps";

const FOLDER = "user-stories/cso-getting-started";

export const CSO_GETTING_STARTED: readonly Step[] = [
  {
    title: "Create an account",
    caption:
      "The CSO signs up with their work email address, their name and their organisation's name.",
    image: `${FOLDER}/01-create-an-account.png`,
  },
  {
    title: "Check your email",
    caption:
      "Turva sends a link to the address. Until it is followed, the CSO cannot open or create a safety file.",
    image: `${FOLDER}/02-check-your-email.png`,
  },
  {
    title: "Confirm the address",
    caption:
      "The link opens this page. Nothing is confirmed until the CSO chooses to confirm it.",
    image: `${FOLDER}/03-confirm-the-address.png`,
  },
  {
    title: "Email confirmed",
    caption: "The address is confirmed, and the CSO is signed in.",
    image: `${FOLDER}/04-email-confirmed.png`,
  },
  {
    title: "Your profile",
    caption:
      "The CSO fills in their profile in three steps. Their name and job role come first.",
    image: `${FOLDER}/05-identity.png`,
  },
  {
    title: "Professional registration",
    caption:
      "Next, their professional regulator and registration number. Turva records them, but cannot check them against the register.",
    image: `${FOLDER}/06-registration.png`,
  },
  {
    title: "Declare the role",
    caption:
      "Last, the CSO declares that they act as a CSO and meet the criteria. Turva records the declaration; it does not confer the role.",
    image: `${FOLDER}/07-declaration.png`,
  },
  {
    title: "Profile saved",
    caption: "The profile says when the CSO made the declaration.",
    image: `${FOLDER}/08-profile-saved.png`,
  },
  {
    title: "No safety files yet",
    caption:
      "Safety files lists the files the CSO can open. There are none yet, so the CSO starts one.",
    image: `${FOLDER}/09-no-safety-files-yet.png`,
  },
  {
    title: "Create a safety file",
    caption:
      "The CSO names the system, chooses the standard, here DCB0160 for deploying a system, and says what the system is for.",
    image: `${FOLDER}/10-create-a-safety-file.png`,
  },
  {
    title: "The new safety file",
    caption:
      "Turva creates the file and records the first version in the CSO's name. Hazards, mitigations and documents are added from here.",
    image: `${FOLDER}/11-the-new-safety-file.png`,
  },
];
