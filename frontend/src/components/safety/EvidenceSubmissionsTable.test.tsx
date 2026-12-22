/**
 * EvidenceSubmissionsTable Component Tests
 */

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import {
  SAMPLE_REPLACED_SUBMISSION,
  SAMPLE_RETURNED_SUBMISSION,
  SAMPLE_VERIFIED_SUBMISSION,
  SAMPLE_WAITING_SUBMISSION,
} from "@/test/safetyFile";
import { renderWithMantine } from "@/test/test-utils";

import EvidenceSubmissionsTable from "./EvidenceSubmissionsTable";

const EVERY = [
  SAMPLE_VERIFIED_SUBMISSION,
  SAMPLE_WAITING_SUBMISSION,
  SAMPLE_REPLACED_SUBMISSION,
  SAMPLE_RETURNED_SUBMISSION,
];

describe("EvidenceSubmissionsTable", () => {
  it("shows who sent each, when, its outcome and a returned one's reason", () => {
    renderWithMantine(<EvidenceSubmissionsTable mitigationId="MIT-001" submissions={EVERY} />);

    const table = screen.getByRole("table", { name: "Evidence submissions for MIT-001" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Member", "Sent", "Outcome", "Reason"]);
    for (const label of ["Verified", "Waiting", "Replaced", "Returned"]) {
      expect(within(table).getByText(label)).toBeInTheDocument();
    }
    expect(within(table).getByText(SAMPLE_RETURNED_SUBMISSION.reason)).toBeInTheDocument();
  });

  it("says nothing has been sent yet when there is nothing", () => {
    renderWithMantine(<EvidenceSubmissionsTable mitigationId="MIT-001" submissions={[]} />);

    expect(screen.getByText("No evidence sent yet.")).toBeInTheDocument();
  });

  it("opens a submission to show the statement and references as typed, never as links", async () => {
    renderWithMantine(
      <EvidenceSubmissionsTable
        mitigationId="MIT-001"
        submissions={[SAMPLE_WAITING_SUBMISSION]}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: SAMPLE_WAITING_SUBMISSION.name }));

    const dialog = within(await screen.findByRole("dialog", { name: "Evidence for MIT-001" }));
    expect(
      dialog.getByText(/^Flagging switched on for every practice on 4 March 2026\./),
    ).toBeInTheDocument();
    for (const reference of SAMPLE_WAITING_SUBMISSION.references) {
      expect(dialog.getByText(reference)).toBeInTheDocument();
    }
    expect(dialog.queryByRole("link")).not.toBeInTheDocument();
  });

  it("names who returned one, and why", async () => {
    renderWithMantine(
      <EvidenceSubmissionsTable
        mitigationId="MIT-001"
        submissions={[SAMPLE_RETURNED_SUBMISSION]}
      />,
    );

    await userEvent.click(
      screen.getByRole("button", { name: SAMPLE_RETURNED_SUBMISSION.name }),
    );

    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/^By Dr Anita Patel, on/)).toBeInTheDocument();
    expect(dialog.getByText(SAMPLE_RETURNED_SUBMISSION.reason)).toBeInTheDocument();
    expect(dialog.getByText("None given.")).toBeInTheDocument();
  });

  it("says when a waiting submission's sender no longer has access", () => {
    renderWithMantine(
      <EvidenceSubmissionsTable
        mitigationId="MIT-001"
        submissions={[{ ...SAMPLE_WAITING_SUBMISSION, sender_has_access: false }]}
      />,
    );

    expect(screen.getByText("No longer has access")).toBeInTheDocument();
  });
});
