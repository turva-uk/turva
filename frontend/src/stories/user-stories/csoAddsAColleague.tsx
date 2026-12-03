/**
 * The steps of the user story "CSO adds a colleague".
 *
 * The demo organisation's administrator, the demo file's Clinical Safety
 * Officer (CSO), invites a colleague, appoints them both as the
 * organisation's CSOs, adopts the demo file into the organisation and
 * names the colleague on its team. Step 1 is a made-up view, since Turva
 * has no page to create an organisation; the rest are screenshots.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-a-colleague.spec.ts`;
 * the two name the same files. Every name in them is made up.
 */

import type { Step } from "./steps";
import CreateOrganisationView from "./views/CreateOrganisationView";

const FOLDER = "user-stories/cso-adds-a-colleague";

export const CSO_ADDS_A_COLLEAGUE: readonly Step[] = [
  {
    title: "An operator creates the organisation",
    caption:
      "Turva's operator creates Riverbank Health Federation and names Dr Anita Patel, its CSO, as the first administrator. Turva has no page for this yet: today an operator runs a command.",
    view: () => <CreateOrganisationView />,
  },
  {
    title: "Your organisations",
    caption:
      "Dr Patel's organisations show Riverbank Health Federation. She is its administrator, but nobody is appointed as its CSO yet.",
    image: `${FOLDER}/02-organisations.png`,
  },
  {
    title: "The organisation",
    caption:
      "Its page lists the members and their appointments, the invitations, the safety files it has adopted and a history of its administration.",
    image: `${FOLDER}/03-the-organisation.png`,
  },
  {
    title: "Invite a colleague",
    caption: "Dr Patel invites a colleague by their work email address.",
    image: `${FOLDER}/04-invite-a-colleague.png`,
  },
  {
    title: "Invitation sent",
    caption: "Turva emails the colleague a link. An invitation offers membership only.",
    image: `${FOLDER}/05-invitation-sent.png`,
  },
  {
    title: "The invitation",
    caption:
      "Ruth Adeyemi opens the link. It says who invited her, and that she must first sign in or create an account with the invited address.",
    image: `${FOLDER}/06-the-invitation.png`,
  },
  {
    title: "Create an account",
    caption: "She creates an account with the address the invitation was sent to.",
    image: `${FOLDER}/07-create-an-account.png`,
  },
  {
    title: "Email confirmed",
    caption: "She confirms the address from the link Turva sends her.",
    image: `${FOLDER}/08-email-confirmed.png`,
  },
  {
    title: "Declare the role",
    caption:
      "She records her regulator and registration number, and declares that she acts as a CSO. An organisation can appoint only somebody who has made this declaration.",
    image: `${FOLDER}/09-declare-the-role.png`,
  },
  {
    title: "Accept the invitation",
    caption:
      "She opens the invitation again. Accepting makes her a member and nothing more: it is not a CSO appointment, and it gives no access to safety evidence.",
    image: `${FOLDER}/10-accept-the-invitation.png`,
  },
  {
    title: "Membership accepted",
    caption: "Ruth Adeyemi is now a member of Riverbank Health Federation.",
    image: `${FOLDER}/11-membership-accepted.png`,
  },
  {
    title: "A new member",
    caption:
      "Back on the organisation's page, Dr Patel sees her new member, with no appointment.",
    image: `${FOLDER}/12-a-new-member.png`,
  },
  {
    title: "Appoint the colleague",
    caption:
      "Dr Patel appoints her as a CSO. An appointment is the organisation's decision: Turva does not check the professional register.",
    image: `${FOLDER}/13-appoint-the-colleague.png`,
  },
  {
    title: "Appoint themselves",
    caption:
      "Dr Patel appoints herself too. Being the administrator does not make her a CSO, and only an appointed CSO can be named on a file's team.",
    image: `${FOLDER}/14-appoint-themselves.png`,
  },
  {
    title: "Both appointed",
    caption: "Both are now the organisation's appointed CSOs.",
    image: `${FOLDER}/15-both-appointed.png`,
  },
  {
    title: "Adopt the file",
    caption:
      "On the BP@Home file's team page, Dr Patel chooses the organisation. Adopting the file into it names her as the file's accountable CSO.",
    image: `${FOLDER}/16-adopt-the-file.png`,
  },
  {
    title: "Name the colleague",
    caption:
      "She names Ruth Adeyemi as a collaborator, who can then read and edit the whole file, and says why. A team change does not change any risk score.",
    image: `${FOLDER}/17-name-the-colleague.png`,
  },
  {
    title: "The file team",
    caption:
      "The file records its organisation, its accountable CSO and its collaborator, as a new version in Dr Patel's name.",
    image: `${FOLDER}/18-the-file-team.png`,
  },
];
