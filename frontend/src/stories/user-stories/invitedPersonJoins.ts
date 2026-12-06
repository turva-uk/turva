/**
 * The steps of the journey's story 7, "The invited person joins".
 *
 * A better way to join than Turva has today: the colleague opens the
 * invitation from their email, creates an account with the invited address
 * already filled in, comes straight back to the invitation to accept it,
 * and is then offered declaring the role. No second email, and no going
 * back to the inbox.
 *
 * Every step but the last is made up. The last, declaring the role, is a
 * screenshot of the real profile page, taken by
 * `e2e/user-stories/cso-adds-a-colleague.spec.ts`. Every name is made up.
 */

import { createElement } from "react";
import type { Step } from "./steps";
import AcceptInvitationView from "./views/AcceptInvitationView";
import CreateAccountFromInvitationView from "./views/CreateAccountFromInvitationView";
import InvitationEmailView from "./views/InvitationEmailView";
import JoinChoicesView from "./views/JoinChoicesView";
import JoinedView from "./views/JoinedView";

const FOLDER = "user-stories/cso-adds-a-colleague";

export const INVITED_PERSON_JOINS: readonly Step[] = [
  {
    title: "The invitation email",
    caption:
      "The colleague receives an email from Turva saying who invited them, and to which organisation, with one button to open the invitation.",
    plain: true,
    view: () => createElement(InvitationEmailView),
  },
  {
    title: "The invitation",
    caption:
      "The invitation says what it offers, and gives two ways on. Someone new to Turva creates an account; someone who has one signs in. Either way they come straight back here.",
    plain: true,
    view: () => createElement(JoinChoicesView),
  },
  {
    title: "Create your account",
    caption:
      "The invited address is already filled in. Opening the invitation from that inbox has shown they can read its email, so Turva does not send a second one to confirm it.",
    plain: true,
    view: () => createElement(CreateAccountFromInvitationView),
  },
  {
    title: "Accept the invitation",
    caption:
      "Turva brings them straight back to the invitation, signed in. Accepting makes them a member and nothing more.",
    plain: true,
    view: () => createElement(AcceptInvitationView),
  },
  {
    title: "Membership accepted",
    caption:
      "They are now a member. The next thing on offer is declaring that they act as a CSO, since the organisation can appoint only somebody who has.",
    plain: true,
    view: () => createElement(JoinedView),
  },
  {
    title: "Declare the role",
    caption:
      "On their profile, they record their regulator and registration number, and declare that they act as a CSO.",
    image: `${FOLDER}/11-declare-the-role.png`,
    highlight: [
      { label: "1. Tick to say you act as a CSO" },
      { label: "2. Tick to say you meet the criteria" },
      { label: "3. Press to save" },
    ],
  },
];
