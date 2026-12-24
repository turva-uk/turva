/**
 * Words and checks shared by the two ways of accepting an invitation: the
 * link from the email, and the invitations waiting for a confirmed email
 * address. One copy, so both pages say the same thing.
 */

import type { WaitingInvitation } from "@/api/types";

/** What joining gives, said before anyone accepts. */
export const MEMBERSHIP_ONLY =
  "Joining this organisation grants membership only, not a CSO appointment or access to safety evidence.";

/** The same, said of several organisations at once. */
export const MEMBERSHIP_ONLY_EACH =
  "Joining any of them grants membership only, not a CSO appointment or access to safety evidence.";

/** The page that lists the invitations waiting for the signed-in person. */
export const WAITING_INVITATIONS_PATH = "/organisations/invitations";

/** An invitation's expiry, as a date: "30 December 2026". */
export function formatExpiry(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isWaitingInvitation(value: unknown): value is WaitingInvitation {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.organisation_name === "string" &&
    typeof value.inviter_name === "string" &&
    typeof value.expires_at === "string"
  );
}

/** Whether a reply is the list `GET /invitations/waiting/` sends. */
export function isWaitingInvitationList(
  value: unknown,
): value is { invitations: WaitingInvitation[] } {
  return (
    isRecord(value) &&
    Array.isArray(value.invitations) &&
    value.invitations.every(isWaitingInvitation)
  );
}

/** Whether a confirmation's reply says invitations are waiting. Anything else is no. */
export function saysInvitationsWaiting(value: unknown): boolean {
  return isRecord(value) && value.invitations_waiting === true;
}
