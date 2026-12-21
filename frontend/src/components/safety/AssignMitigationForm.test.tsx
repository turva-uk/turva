/**
 * AssignMitigationForm Component Tests
 *
 * The Delegation section is a table of the people working on a
 * mitigation. A CSO on the team delegates it through a modal and takes it
 * back on each row; anyone else only reads the table.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import {
  FLAGGING_MITIGATION,
  SAMPLE_FORMER_MEMBER,
  SAMPLE_MEMBER_CHOICES,
  SAMPLE_MITIGATION_MEMBERS,
} from "@/test/safetyFile";
import type { FormSubmitResult } from "@/components/form/Form";
import type { MemberChoice, MitigationMember } from "@/lib/safety";
import AssignMitigationForm, { type DelegationValues } from "./AssignMitigationForm";

const PRIYA = "Priya Shah, priya.shah@riverbank.example.nhs.uk";

const DELEGATED: FormSubmitResult<DelegationValues> = {
  state: "success",
  message: { title: "Delegated", description: "Priya Shah can now read MIT-001." },
};

const REFUSED: FormSubmitResult<DelegationValues> = {
  state: "error",
  message: { title: "Not delegated", description: "Somebody changed this safety file." },
};

function renderForm({
  members = SAMPLE_MITIGATION_MEMBERS,
  choices = SAMPLE_MEMBER_CHOICES,
  canGive = true,
  result = DELEGATED,
}: {
  members?: MitigationMember[];
  choices?: MemberChoice[];
  canGive?: boolean;
  result?: FormSubmitResult<DelegationValues>;
} = {}) {
  const onGive = vi.fn<
    (membershipId: string, reason: string) => Promise<FormSubmitResult<DelegationValues>>
  >(async () => result);
  const onTakeBack = vi.fn<(membershipId: string) => void>();
  const props = {
    mitigation: FLAGGING_MITIGATION,
    members,
    choices,
    canGive,
    onGive,
    onTakeBack,
  };
  const view = renderWithMantine(<AssignMitigationForm {...props} />);

  return { onGive, onTakeBack, props, ...view };
}

async function openModal() {
  await userEvent.click(screen.getByRole("button", { name: "Delegate to a member" }));

  return screen.findByRole("dialog", { name: `Delegate ${FLAGGING_MITIGATION.id}` });
}

async function fillIn(dialog: HTMLElement) {
  const inside = within(dialog);
  await userEvent.click(inside.getByRole("combobox", { name: "Member" }));
  await userEvent.click(await screen.findByRole("option", { name: PRIYA }));
  await userEvent.type(inside.getByRole("textbox", { name: "Delegation ask" }), "Runs it.");
}

describe("AssignMitigationForm", () => {
  it("is headed Delegation, then a table of the people working on it", () => {
    renderForm({ members: [...SAMPLE_MITIGATION_MEMBERS, SAMPLE_FORMER_MEMBER] });

    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Delegation",
    ]);
    const table = screen.getByRole("table", {
      name: `People working on ${FLAGGING_MITIGATION.id}`,
    });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent(/Sam Rivers.*sam\.rivers@.*Working on it.*Take back/);
    expect(rows[2]).toHaveTextContent(/Joseph Okafor.*No access: no longer a member/);
  });

  it("says when nobody is working on it, and still offers to delegate it", () => {
    renderForm({ members: [] });

    expect(screen.getByText("Not delegated yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delegate to a member" })).toBeInTheDocument();
    expect(screen.queryByText(/Nobody has been given/)).not.toBeInTheDocument();
  });

  it("delegates it through a modal, with the member and the delegation ask", async () => {
    const { onGive } = renderForm();

    const dialog = await openModal();
    await fillIn(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Delegate" }));

    expect(onGive).toHaveBeenCalledWith(SAMPLE_MEMBER_CHOICES[0]?.membership_id, "Runs it.");
    expect(await within(dialog).findByText("Delegated")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("marks both fields required, with no helper text under the ask", async () => {
    renderForm();

    const dialog = within(await openModal());

    expect(dialog.getByRole("combobox", { name: "Member" })).toBeRequired();
    const ask = dialog.getByRole("textbox", { name: "Delegation ask" });
    expect(ask).toBeRequired();
    expect(ask).not.toHaveAccessibleDescription();
  });

  it("keeps Delegate unavailable until both are filled in, and says what is missing", async () => {
    const { onGive } = renderForm();

    const dialog = within(await openModal());
    const send = dialog.getByRole("button", { name: "Delegate" });
    await userEvent.click(send);
    await userEvent.click(dialog.getByRole("textbox", { name: "Delegation ask" }));
    await userEvent.tab();

    expect(onGive).not.toHaveBeenCalled();
    expect(send).toHaveAttribute("aria-disabled", "true");
    expect(await dialog.findByText("Write the delegation ask.")).toBeInTheDocument();
  });

  it("keeps the draft in the modal and says why when it is not delegated", async () => {
    renderForm({ result: REFUSED });

    const dialog = await openModal();
    await fillIn(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Delegate" }));

    expect(await within(dialog).findByText(/Somebody changed this safety file/)).toBeVisible();
    expect(within(dialog).getByRole("combobox", { name: "Member" })).toHaveValue(PRIYA);
    expect(within(dialog).getByRole("textbox", { name: "Delegation ask" })).toHaveValue(
      "Runs it.",
    );
  });

  it.each(["removed", "renamed"])(
    "keeps but refuses a member who stops being offered: %s",
    async (change) => {
      const { onGive, props, rerender } = renderForm();
      const dialog = await openModal();
      await fillIn(dialog);

      rerender(
        <AssignMitigationForm
          {...props}
          choices={
            change === "removed"
              ? SAMPLE_MEMBER_CHOICES.slice(1)
              : SAMPLE_MEMBER_CHOICES.map((item) => ({ ...item, name: `Changed ${item.name}` }))
          }
        />,
      );
      await userEvent.click(within(dialog).getByRole("button", { name: "Delegate" }));

      expect(onGive).not.toHaveBeenCalled();
      expect(
        await within(dialog).findByText("This member is no longer offered."),
      ).toBeInTheDocument();
    },
  );

  it("takes it back from the person named on the row's button", async () => {
    const { onTakeBack } = renderForm();

    await userEvent.click(screen.getByRole("button", { name: "Take back from Sam Rivers" }));

    expect(onTakeBack).toHaveBeenCalledWith(SAMPLE_MITIGATION_MEMBERS[0]?.membership_id);
  });

  it("offers neither delegating nor taking back to someone who may not", () => {
    renderForm({ canGive: false });

    expect(screen.getByText("Sam Rivers")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delegate to a member" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Take back/ })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Action" })).toBeNull();
  });

  it("does not take back twice while a take back is under way", () => {
    const { props, rerender } = renderForm();

    rerender(<AssignMitigationForm {...props} saving />);

    expect(screen.getByRole("button", { name: "Take back from Sam Rivers" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
