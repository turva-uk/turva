/**
 * EvidenceSubmissionsTable Component Tests
 */

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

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

  describe("for a CSO who may decide", () => {
    const WAITING = { ...SAMPLE_WAITING_SUBMISSION, can_decide: true };

    function renderDeciding(
      onVerify = vi.fn(async () => null as string | null),
      onReturn = vi.fn(async () => ({
        state: "success" as const,
        message: { title: "Returned" },
      })),
    ) {
      renderWithMantine(
        <EvidenceSubmissionsTable
          mitigationId="MIT-001"
          submissions={[WAITING, SAMPLE_RETURNED_SUBMISSION]}
          onVerify={onVerify}
          onReturn={onReturn}
        />,
      );

      return { onVerify, onReturn };
    }

    it("offers Verify and Return only on the submission it may decide", async () => {
      renderDeciding();

      expect(screen.getAllByRole("button", { name: /^Actions for .* evidence$/ })).toHaveLength(
        1,
      );
      await userEvent.click(
        screen.getByRole("button", { name: "Actions for Sam Rivers's evidence" }),
      );
      expect(await screen.findByRole("menuitem", { name: "Verify" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Return" })).toBeInTheDocument();
    });

    it("verifies only once confirmed, and keeps the pop-up open on a failure", async () => {
      const { onVerify } = renderDeciding(vi.fn(async () => "Somebody saved first."));

      await userEvent.click(
        screen.getByRole("button", { name: "Actions for Sam Rivers's evidence" }),
      );
      await userEvent.click(await screen.findByRole("menuitem", { name: "Verify" }));
      const dialog = await screen.findByRole("dialog", {
        name: "Verify the evidence for MIT-001?",
      });
      expect(onVerify).not.toHaveBeenCalled();
      await userEvent.click(within(dialog).getByRole("button", { name: "Verify" }));

      expect(onVerify).toHaveBeenCalledExactlyOnceWith(WAITING);
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Somebody saved first.",
      );
      expect(dialog).toBeInTheDocument();
    });

    it("returns only with a reason, sent without its surrounding spaces", async () => {
      const { onReturn } = renderDeciding();

      await userEvent.click(
        screen.getByRole("button", { name: "Actions for Sam Rivers's evidence" }),
      );
      await userEvent.click(await screen.findByRole("menuitem", { name: "Return" }));
      const dialog = within(
        await screen.findByRole("dialog", { name: "Return the evidence for MIT-001" }),
      );
      const reason = dialog.getByRole("textbox", { name: /^Reason/ });
      await userEvent.type(reason, "   ");
      // Return can be pressed with no reason: the press sends nothing and says why in the pop-up.
      await userEvent.click(dialog.getByRole("button", { name: "Return" }));
      expect(reason).toHaveAttribute("aria-invalid", "true");
      const problems = await dialog.findByTestId("form-status-narrow");
      expect(problems).toHaveTextContent(
        "Please check the highlighted fields. 1 field needs attention.",
      );
      // The message takes focus a frame after the press, before anyone could type again.
      await waitFor(() => expect(problems).toHaveFocus());
      expect(onReturn).not.toHaveBeenCalled();

      await userEvent.type(reason, "Say which test.  ");
      await userEvent.click(dialog.getByRole("button", { name: "Return" }));
      expect(onReturn).toHaveBeenCalledExactlyOnceWith(WAITING, "Say which test.");
    });

    it("offers nothing to decide without the handlers", () => {
      renderWithMantine(
        <EvidenceSubmissionsTable mitigationId="MIT-001" submissions={[WAITING]} />,
      );

      expect(screen.queryByRole("button", { name: /evidence$/ })).not.toBeInTheDocument();
    });
  });
});
