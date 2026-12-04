/**
 * The steps of the journey's story 5, "The organisation gets an
 * administrator".
 *
 * Dr Patel, named by the operator as the demo organisation's first
 * administrator, finds the organisation and its page.
 *
 * Each image is taken by `e2e/user-stories/cso-adds-a-colleague.spec.ts`.
 * Every name in them is made up.
 */

import type { Step } from "./steps";

const FOLDER = "user-stories/cso-adds-a-colleague";

export const ORGANISATION_GETS_AN_ADMINISTRATOR: readonly Step[] = [
  {
    title: "Your organisations (list)",
    caption:
      "The lead CSO is able to see the new organisation under the organisations navlink. The lead CSO is its administrator, but nobody is appointed as its CSO yet.",
    image: `${FOLDER}/02-organisations.png`,
    highlight: { label: "Open this" },
  },
  {
    title: "The organisation",
    caption:
      "This page lists the members and their appointments, the invitations, the safety files it has adopted and a history of its administration. Being its administrator gives no access to safety evidence.",
    image: `${FOLDER}/03-the-organisation.png`,
  },
];
