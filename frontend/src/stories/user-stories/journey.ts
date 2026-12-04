/**
 * The whole journey the user stories tell, in fourteen stories: from setting
 * Turva up on the client's server to downloading the finished deployment
 * safety file. It covers the technical work as well as what the client's
 * people do.
 *
 * Each story is numbered by its place in the journey, and Storybook lists
 * them in that order. A story Turva cannot show yet, or whose screenshots
 * are not taken yet, is a placeholder: one page saying it is under
 * construction, and what it will show.
 */

import { ADMINISTRATOR_APPOINTS_THE_CSO } from "./administratorAppointsTheCso";
import { ADMINISTRATOR_INVITES_SOMEONE } from "./administratorInvitesSomeone";
import { CONTROL_A_HAZARD } from "./controlAHazard";
import { CREATE_THE_OPERATOR } from "./createTheOperator";
import { INVITED_PERSON_JOINS } from "./invitedPersonJoins";
import { OPERATOR_ADDS_THE_ORGANISATION } from "./operatorAddsTheOrganisation";
import { ORGANISATION_GETS_AN_ADMINISTRATOR } from "./organisationGetsAnAdministrator";
import { SET_UP_TURVA } from "./setUpTurva";
import { CHECK_WHAT_TURVA_READ_STEPS } from "./checkWhatTurvaRead";
import { DOWNLOAD_THE_FINISHED_FILE_STEPS } from "./downloadTheFinishedFile";
import { SIGN_IN } from "./signIn";
import { SIGN_IT_OFF_STEPS } from "./signItOff";
import { UPLOAD_THE_DCB0129_STEPS } from "./uploadTheDcb0129";
import type { Step } from "./steps";
import { TEAM_GETS_IT_READY } from "./teamGetsItReady";

/** What every story of the journey has. */
type StoryText = {
  /** Its place in the journey, counting from 1 */
  number: number;
  /** What happens, in a few words: "An operator adds the organisation" */
  title: string;
};

/** A story told in steps, each a screenshot or a made-up view. */
export type BuiltStory = StoryText & {
  steps: readonly Step[];
};

/** A story still to be written, shown as one page saying so. */
export type PlaceholderStory = StoryText & {
  /** What the story will show, and why it is not written yet */
  about: string;
};

/** One story of the journey. */
export type JourneyStory = BuiltStory | PlaceholderStory;

/** Whether *story* is still to be written. */
export function isPlaceholder(story: JourneyStory): story is PlaceholderStory {
  return "about" in story;
}

export const JOURNEY: readonly JourneyStory[] = [
  { number: 1, title: "Set up Turva on the client's server", steps: SET_UP_TURVA },
  { number: 2, title: "Create the operator", steps: CREATE_THE_OPERATOR },
  { number: 3, title: "Someone signs in", steps: SIGN_IN },
  {
    number: 4,
    title: "An operator adds the organisation",
    steps: OPERATOR_ADDS_THE_ORGANISATION,
  },
  {
    number: 5,
    title: "The organisation gets an administrator",
    steps: ORGANISATION_GETS_AN_ADMINISTRATOR,
  },
  {
    number: 6,
    title: "The administrator invites someone",
    steps: ADMINISTRATOR_INVITES_SOMEONE,
  },
  { number: 7, title: "The invited person joins", steps: INVITED_PERSON_JOINS },
  {
    number: 8,
    title: "The administrator appoints the CSO",
    steps: ADMINISTRATOR_APPOINTS_THE_CSO,
  },
  {
    number: 9,
    title: "The CSO uploads the supplier's DCB0129",
    steps: UPLOAD_THE_DCB0129_STEPS,
  },
  {
    number: 10,
    title: "CSO reads over import from DCB0129",
    steps: CHECK_WHAT_TURVA_READ_STEPS,
  },
  {
    number: 11,
    title: "Preparing the DCB0160 document: record a new hazard",
    steps: TEAM_GETS_IT_READY,
  },
  {
    number: 12,
    title: "Preparing the DCB0160 document: control a hazard",
    steps: CONTROL_A_HAZARD,
  },
  { number: 13, title: "CSO signs off the DCB0160", steps: SIGN_IT_OFF_STEPS },
  {
    number: 14,
    title: "Download the signed off DCB0160",
    steps: DOWNLOAD_THE_FINISHED_FILE_STEPS,
  },
];
