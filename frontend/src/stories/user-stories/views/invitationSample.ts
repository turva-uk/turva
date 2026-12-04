/**
 * The sample invitation the journey's user story 7, "The invited person
 * joins", follows: the one the screenshot run sends from the demo
 * organisation's administrator to a colleague.
 *
 * Made up for the story, and never imported by the app.
 */

export const SAMPLE_INVITATION = {
  organisation: "Riverbank Health Federation",
  inviter: "Dr Anita Patel",
  email: "r.adeyemi@riverbank.example.nhs.uk",
  firstName: "Ruth",
  lastName: "Adeyemi",
  expires: "11 December 2026",
} as const;

/** The invitation's sentence, as the real invitation page words it. */
export const INVITATION_SENTENCE = `${SAMPLE_INVITATION.inviter} has invited you to join ${SAMPLE_INVITATION.organisation}. The invitation expires on ${SAMPLE_INVITATION.expires}.`;

/** What the real invitation page says membership gives. */
export const MEMBERSHIP_ONLY =
  "This invitation grants membership only, not a CSO appointment or access to safety evidence. Nothing happens until you choose Accept invitation.";
