import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getGuidanceNote, renderWithMantine } from "@/test/test-utils";
import { SAMPLE_HEAD, SAMPLE_MY_ASSIGNMENT } from "@/test/safetyFile";
import type { AssigneeStatus } from "@/lib/safety";
import AssignmentEvidenceForm from "./AssignmentEvidenceForm";

function renderForm() {
  const onSubmit = vi.fn<(status: AssigneeStatus, evidence: string) => void>();
  renderWithMantine(
    <AssignmentEvidenceForm assignment={SAMPLE_MY_ASSIGNMENT} onSubmit={onSubmit} />,
  );

  return { onSubmit };
}

describe("AssignmentEvidenceForm", () => {
  it("refuses implemented with no evidence, saying why beside the field and counting it for the page", async () => {
    const onSubmit = vi.fn();
    const onProblems = vi.fn();
    renderWithMantine(
      <AssignmentEvidenceForm
        assignment={SAMPLE_MY_ASSIGNMENT}
        onSubmit={onSubmit}
        onProblems={onProblems}
      />,
    );

    await userEvent.click(screen.getByRole("combobox", { name: "Status" }));
    await userEvent.click(await screen.findByRole("option", { name: "Implemented: in place" }));
    const save = screen.getByRole("button", { name: "Save evidence" });
    expect(save).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.click(save);
    await userEvent.click(save);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onProblems).toHaveBeenNthCalledWith(1, 1);
    expect(onProblems).toHaveBeenNthCalledWith(2, 1);
    expect(
      screen.getByText(
        "Record an evidence statement before marking the mitigation implemented.",
      ),
    ).toBeVisible();
  });

  it("names the mitigation, who asked and for which file", () => {
    renderForm();

    expect(screen.getByRole("heading", { name: /^MIT-001: / })).toBeInTheDocument();
    expect(screen.getByText(/Asked by Dr Anita Patel/)).toBeInTheDocument();
  });

  it("saves the status and the evidence", async () => {
    const { onSubmit } = renderForm();

    await userEvent.click(screen.getByRole("combobox", { name: "Status" }));
    await userEvent.click(await screen.findByRole("option", { name: "Implemented: in place" }));
    await userEvent.type(screen.getByLabelText(/Evidence/), "Tested on 7 November 2026.");
    await userEvent.click(screen.getByRole("button", { name: "Save evidence" }));

    expect(onSubmit).toHaveBeenCalledWith(
      "implemented",
      "Tested on 7 November 2026.",
      SAMPLE_HEAD,
    );
  });

  it("interrupts when the assignment changes under an open draft", () => {
    const onSubmit = vi.fn();
    const { rerender } = renderWithMantine(
      <AssignmentEvidenceForm assignment={SAMPLE_MY_ASSIGNMENT} onSubmit={onSubmit} />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    rerender(
      <AssignmentEvidenceForm
        assignment={{ ...SAMPLE_MY_ASSIGNMENT, head_sha: "f".repeat(40) }}
        onSubmit={onSubmit}
      />,
    );

    expect(
      screen.getByRole("alert", { name: "Read-only opened assignment" }),
    ).toHaveTextContent(/not the opened assignment\/version/);
  });

  it("shows a status it cannot change as standing guidance, without interrupting", () => {
    renderWithMantine(
      <AssignmentEvidenceForm
        assignment={{
          ...SAMPLE_MY_ASSIGNMENT,
          mitigation: { ...SAMPLE_MY_ASSIGNMENT.mitigation, status: "verified" },
        }}
        onSubmit={vi.fn()}
      />,
    );

    expect(getGuidanceNote("Read-only opened assignment")).toHaveTextContent(
      "Recorded status verified cannot be changed by this form.",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not offer withdrawing the mitigation", async () => {
    renderForm();

    await userEvent.click(screen.getByRole("combobox", { name: "Status" }));

    expect(screen.queryByRole("option", { name: /withdrawn/i })).not.toBeInTheDocument();
  });
});
