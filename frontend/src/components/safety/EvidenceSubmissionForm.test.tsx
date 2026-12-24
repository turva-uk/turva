/**
 * EvidenceSubmissionForm Component Tests
 */

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { FormSubmitResult } from "@/components/form/Form";
import { renderWithRouter } from "@/test/test-utils";

import EvidenceSubmissionForm, { type EvidenceValues } from "./EvidenceSubmissionForm";

const SENT: FormSubmitResult<EvidenceValues> = {
  state: "success",
  message: { title: "Evidence sent" },
};

function renderForm(onSubmit = vi.fn(async () => SENT)) {
  renderWithRouter(<EvidenceSubmissionForm onSubmit={onSubmit} />, {
    routePath: "/",
  });

  return { onSubmit, user: userEvent.setup() };
}

describe("EvidenceSubmissionForm", () => {
  it("sends the statement exactly as typed, with the references that are not blank", async () => {
    const { onSubmit, user } = renderForm();

    await user.type(screen.getByLabelText(/^Evidence/), "  First line{Enter}Second line  ");
    await user.type(screen.getByLabelText("Reference 1"), "Change ticket CHG-1042");
    await user.click(screen.getByRole("button", { name: "Add a reference" }));
    await user.click(screen.getByRole("button", { name: "Add a reference" }));
    await user.type(screen.getByLabelText("Reference 3"), " https://example.org/test ");
    await user.click(screen.getByRole("button", { name: "Send evidence" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
        statement: "  First line\nSecond line  ",
        references: ["Change ticket CHG-1042", " https://example.org/test "],
      }),
    );
  });

  it("asks for the evidence, and a press without it sends nothing and says why", async () => {
    const { onSubmit, user } = renderForm();

    const statement = screen.getByLabelText(/^Evidence/);
    await user.type(statement, "   ");
    const send = screen.getByRole("button", { name: "Send evidence" });
    // Pressable while the evidence is missing: a greyed-out button cannot say what is missing.
    expect(send).not.toHaveAttribute("aria-disabled", "true");
    await user.click(send);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(statement).toHaveAttribute("aria-invalid", "true");
    expect(statement).toHaveAccessibleDescription(/Write what shows it is in place/);
    const status = await screen.findByTestId("form-status");
    expect(status).toHaveTextContent("Please check the highlighted fields");
    expect(status).toHaveTextContent("1 field needs attention.");
    expect(status).toHaveFocus();
  });

  it("takes any number of references, and lets each be removed", async () => {
    const { onSubmit, user } = renderForm();

    for (let added = 0; added < 11; added += 1) {
      await user.click(screen.getByRole("button", { name: "Add a reference" }));
    }
    expect(screen.getByLabelText("Reference 12")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Reference 2"), "Kept");
    await user.click(screen.getByRole("button", { name: "Remove reference 1" }));
    expect(screen.getByLabelText("Reference 1")).toHaveValue("Kept");
    expect(screen.queryByLabelText("Reference 12")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/^Evidence/), "Done.");
    await user.click(screen.getByRole("button", { name: "Send evidence" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
        statement: "Done.",
        references: ["Kept"],
      }),
    );
  });

  it("offers no status, so a member cannot mark a mitigation verified or implemented", () => {
    renderForm();

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Verified/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Implemented/)).not.toBeInTheDocument();
  });

  it("ends with its buttons, with no note on what a CSO does next", () => {
    renderForm();

    expect(screen.queryByText(/A CSO/)).not.toBeInTheDocument();
  });

  it("keeps every word after a failed send, and says why at the top", async () => {
    const { user } = renderForm(
      vi.fn(async (): Promise<FormSubmitResult<EvidenceValues>> => ({
        state: "error",
        message: {
          title: "Evidence not sent",
          description: "MIT-001 changed after you opened it.",
          action: { label: "Open latest version", href: "/latest" },
        },
      })),
    );

    await user.type(screen.getByLabelText(/^Evidence/), "A careful statement.");
    await user.type(screen.getByLabelText("Reference 1"), "CHG-1042");
    await user.click(screen.getByRole("button", { name: "Send evidence" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Evidence not sent");
    expect(alert).toHaveTextContent("Your entries have not been cleared.");
    expect(screen.getByRole("link", { name: /Open latest version/ })).toHaveAttribute(
      "href",
      "/latest",
    );
    expect(screen.getByLabelText(/^Evidence/)).toHaveValue("A careful statement.");
    expect(screen.getByLabelText("Reference 1")).toHaveValue("CHG-1042");
    // The message comes first in the form, above the fields.
    expect(
      alert.compareDocumentPosition(screen.getByLabelText(/^Evidence/)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("caps a reference at the length the server takes", async () => {
    const { onSubmit, user } = renderForm();

    const reference = screen.getByLabelText("Reference 1");
    await user.click(reference);
    await user.paste("x".repeat(1001));
    await user.tab();

    expect(reference).toHaveAccessibleDescription(/1,000 characters/);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
