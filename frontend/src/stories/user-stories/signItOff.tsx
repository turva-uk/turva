/**
 * The steps of the journey's story 13, "CSO signs off the DCB0160".
 *
 * Turva has no sign-off yet, so every step is a page made up in Storybook
 * inside the app's own frame, with sample data. It tells one plausible
 * way sign-off could go. Who may sign, what a later change does, whether
 * there is one stage or two, and how the sign-off table and registration
 * are recorded are for a Clinical Safety Officer to decide, not this
 * story. Made up for the story, and never imported by the app.
 */

import type { ReactNode } from "react";
import type { Step } from "./steps";
import AppFrame from "./views/AppFrame";
import { SAMPLE_FILE, SIGNER } from "./views/signOffSample";
import SignedOffReportView from "./views/SignedOffReportView";
import SignOffApprovalView from "./views/SignOffApprovalView";
import SignOffAuditTrailView from "./views/SignOffAuditTrailView";
import SignOffConfirmView from "./views/SignOffConfirmView";
import SignOffFileView from "./views/SignOffFileView";

/** A made-up page inside the app's frame, under the safety file's link. */
function inFrame(page: ReactNode): ReactNode {
  return (
    <AppFrame
      signedInAs={SIGNER.name}
      sublink={{ parent: "/safety-files", to: SAMPLE_FILE.path, label: SAMPLE_FILE.shortName }}
    >
      {page}
    </AppFrame>
  );
}

export const SIGN_IT_OFF_STEPS: readonly Step[] = [
  {
    title: "The file is ready",
    caption:
      "The team has finished its work, and the file is still a draft. Its next step is for the CSO to sign the safety case off.",
    plain: true,
    view: () => inFrame(<SignOffFileView highlight="open-sign-off" />),
  },
  {
    title: "What is being signed",
    caption:
      "The sign-off panel shows the exact version the CSO would approve, in full, and what the file holds at that version.",
    plain: true,
    view: () => inFrame(<SignOffApprovalView highlighted />),
  },
  {
    title: "Confirm it is them",
    caption:
      "Before the approval is recorded, the CSO enters a code from their authenticator app, so nobody else can sign in their name.",
    plain: true,
    view: () => inFrame(<SignOffConfirmView />),
  },
  {
    title: "Signed off",
    caption:
      "The file now reads as approved by the CSO, and the safety case report's sign-off table records who signed, when, and which version.",
    plain: true,
    view: () => inFrame(<SignedOffReportView />),
  },
  {
    title: "In the audit trail",
    caption:
      "The approval is saved as a new change in the CSO's name, at the top of the audit trail, naming the version they approved.",
    plain: true,
    view: () => inFrame(<SignOffAuditTrailView />),
  },
  {
    title: "A change after sign-off",
    caption:
      "Later, a team member edits a hazard. The file shows as a draft again, and the earlier approval stays listed against the version it was given at.",
    plain: true,
    view: () => inFrame(<SignOffFileView changedSinceApproval highlight="earlier-approval" />),
  },
];
