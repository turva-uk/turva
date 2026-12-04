/**
 * The steps of the journey's story 6, "The administrator invites someone".
 *
 * The organisation's administrator opens the organisation, invites a
 * colleague by email, and sees the invitation sent.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-a-colleague.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const FOLDER = "user-stories/cso-adds-a-colleague";

export const ADMINISTRATOR_INVITES_SOMEONE: readonly Step[] = [
  {
    title: "Open the organisation",
    caption:
      "The administrator opens Organisations in the side bar, and chooses the organisation from the list.",
    image: `${FOLDER}/04-open-the-organisation.png`,
    highlight: { label: "Open this" },
  },
  {
    title: "Send an invitation",
    caption: "On the organisation's page, the administrator creates an invite.",
    image: `${FOLDER}/05-press-invite-a-member.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Invite a colleague",
    caption: "The administrator invites a colleague, another CSO, by their work email address.",
    image: `${FOLDER}/06-invite-a-colleague.png`,
    highlight: { label: "Press this" },
  },
  {
    title: "Invitation sent",
    caption: "Turva emails the colleague a link. An invitation offers membership only.",
    image: `${FOLDER}/07-invitation-sent.png`,
    highlight: { label: "Press this" },
  },
];
