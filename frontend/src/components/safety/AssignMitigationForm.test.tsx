import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import {
  FLAGGING_MITIGATION,
  SAMPLE_FORMER_MEMBER,
  SAMPLE_MEMBER_CHOICES,
  SAMPLE_MITIGATION_MEMBERS,
} from "@/test/safetyFile";
import type { MemberChoice, MitigationMember } from "@/lib/safety";
import AssignMitigationForm from "./AssignMitigationForm";

const PRIYA = "Priya Shah, priya.shah@riverbank.example.nhs.uk";

function renderForm({
  members = SAMPLE_MITIGATION_MEMBERS,
  choices = SAMPLE_MEMBER_CHOICES,
  canGive = true,
}: { members?: MitigationMember[]; choices?: MemberChoice[]; canGive?: boolean } = {}) {
  const onGive = vi.fn<(membershipId: string, reason: string) => void>();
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

describe("AssignMitigationForm", () => {
  it("gives the mitigation to the chosen member with a reason", async () => {
    const { onGive } = renderForm();

    await userEvent.click(screen.getByRole("combobox", { name: "Member" }));
    await userEvent.click(await screen.findByRole("option", { name: PRIYA }));
    await userEvent.type(screen.getByRole("textbox", { name: "Reason" }), "Runs the report.");
    await userEvent.click(screen.getByRole("button", { name: "Give mitigation" }));

    expect(onGive).toHaveBeenCalledWith(
      SAMPLE_MEMBER_CHOICES[0]?.membership_id,
      "Runs the report.",
    );
  });

  it("asks for a member and a reason before giving it", async () => {
    const { onGive } = renderForm();

    await userEvent.click(screen.getByRole("button", { name: "Give mitigation" }));

    expect(onGive).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a member.")).toBeInTheDocument();
    expect(screen.getByText("Give a reason.")).toBeInTheDocument();
  });

  it("labels one person, or several, working on it", () => {
    const { rerender, props } = renderForm();
    expect(screen.getByRole("heading", { name: "Member working on it" })).toBeInTheDocument();

    rerender(
      <AssignMitigationForm
        {...props}
        members={[...SAMPLE_MITIGATION_MEMBERS, SAMPLE_FORMER_MEMBER]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Members working on it" })).toBeInTheDocument();
  });

  it("says a member who has left has no access", () => {
    renderForm({ members: [SAMPLE_FORMER_MEMBER] });

    expect(
      screen.getByText(/Joseph Okafor.*No longer a member, so this gives no access/),
    ).toBeInTheDocument();
  });

  it("takes it back from the member named on the button", async () => {
    const { onTakeBack } = renderForm();

    await userEvent.click(screen.getByRole("button", { name: "Take back from Sam Rivers" }));

    expect(onTakeBack).toHaveBeenCalledWith(SAMPLE_MITIGATION_MEMBERS[0]?.membership_id);
  });

  it("offers neither giving nor taking back to someone who may not", () => {
    renderForm({ canGive: false });

    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Take back/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Sam Rivers/)).toBeInTheDocument();
  });

  it.each(["removed", "renamed"])(
    "keeps but refuses a member who stops being offered: %s",
    async (change) => {
      const { onGive, props, rerender } = renderForm();
      await userEvent.click(screen.getByRole("combobox", { name: "Member" }));
      await userEvent.click(await screen.findByRole("option", { name: PRIYA }));
      await userEvent.type(screen.getByRole("textbox", { name: "Reason" }), "Runs the report.");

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
      await userEvent.click(screen.getByRole("button", { name: "Give mitigation" }));

      expect(onGive).not.toHaveBeenCalled();
      expect(screen.getByText("This member is no longer offered.")).toBeInTheDocument();
    },
  );

  it("does not clear the choice while a request is under way", async () => {
    const { props, rerender } = renderForm();
    await userEvent.click(screen.getByRole("combobox", { name: "Member" }));
    await userEvent.click(await screen.findByRole("option", { name: PRIYA }));

    rerender(<AssignMitigationForm {...props} saving />);
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(screen.getByRole("combobox", { name: "Member" })).toHaveValue(PRIYA);
  });
});
