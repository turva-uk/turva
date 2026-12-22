/**
 * AssignMitigationForm Component Tests
 *
 * The Delegation section is a table of every delegation of a mitigation,
 * removed ones included. A CSO on the team delegates it through a modal
 * and removes access from a row's menu, after confirming; anyone else
 * only reads the table.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import {
  FLAGGING_MITIGATION,
  SAMPLE_DELEGATION,
  SAMPLE_LEFT_DELEGATION,
  SAMPLE_MEMBER_CHOICES,
  SAMPLE_PROMOTED_DELEGATION,
  SAMPLE_REMOVED_DELEGATION,
} from "@/test/safetyFile";
import type { FormSubmitResult } from "@/components/form/Form";
import type { MemberChoice, MitigationDelegation } from "@/lib/safety";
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

const EVERYONE = [SAMPLE_DELEGATION, SAMPLE_LEFT_DELEGATION, SAMPLE_REMOVED_DELEGATION];

function renderForm({
  delegations = [SAMPLE_DELEGATION],
  choices = SAMPLE_MEMBER_CHOICES,
  canGive = true,
  result = DELEGATED,
  error = null,
}: {
  delegations?: MitigationDelegation[];
  choices?: MemberChoice[];
  canGive?: boolean;
  result?: FormSubmitResult<DelegationValues>;
  error?: string | null;
} = {}) {
  const onGive = vi.fn<
    (membershipId: string, reason: string) => Promise<FormSubmitResult<DelegationValues>>
  >(async () => result);
  const onRemoveAccess = vi.fn<(delegation: MitigationDelegation) => Promise<void>>(
    async () => undefined,
  );
  const props = {
    mitigation: FLAGGING_MITIGATION,
    delegations,
    choices,
    canGive,
    onGive,
    onRemoveAccess,
    error,
  };
  const view = renderWithMantine(<AssignMitigationForm {...props} />);

  return { onGive, onRemoveAccess, props, ...view };
}

async function chooseRemoveAccess(name: string) {
  await userEvent.click(screen.getByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Remove access" }));

  return screen.findByRole("dialog", { name: `Remove access to ${FLAGGING_MITIGATION.id}?` });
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
  it("is headed Delegation, then a table of every delegation with its ask and access", () => {
    renderForm({ delegations: EVERYONE });

    expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
      "Delegation",
    ]);
    const table = screen.getByRole("table", {
      name: `People working on ${FLAGGING_MITIGATION.id}`,
    });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Member", "Email", "Delegation ask", "Access", ""]);
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent(
      /Sam Rivers.*sam\.rivers@.*Check the daily report.*Active/,
    );
    expect(rows[2]).toHaveTextContent(/Joseph Okafor.*Test the threshold.*Left organisation/);
    expect(rows[3]).toHaveTextContent(/Amira Hassan.*Draft the alert wording.*Removed/);
  });

  it("offers removing access only on an active delegation", () => {
    renderForm({ delegations: [...EVERYONE, SAMPLE_PROMOTED_DELEGATION] });

    expect(screen.getByRole("button", { name: "Actions for Sam Rivers" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Actions for Joseph Okafor" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Actions for Amira Hassan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Actions for Grace Mensah" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Take back/ })).toBeNull();
  });

  it("badges a delegation removed on naming its member a CSO as Promoted, not Removed", () => {
    renderForm({ delegations: [SAMPLE_PROMOTED_DELEGATION] });

    const [, row] = screen.getAllByRole("row");
    expect(row).toHaveTextContent(/Grace Mensah.*Review the escalation pathway.*Promoted/);
    expect(row).not.toHaveTextContent("Removed");
    const badge = within(row as HTMLElement)
      .getByText("Promoted")
      .closest<HTMLElement>(".mantine-Badge-root");
    expect(badge?.style.getPropertyValue("--badge-bg")).toBe("var(--neutral-color)");
  });

  it("offers the first delegation as a card in the table's place", async () => {
    renderForm({ delegations: [] });

    expect(screen.getByText("Not delegated yet")).toBeInTheDocument();
    expect(
      screen.getByText("Delegate this mitigation to a member of the organisation."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    // The card's button is the one way in: the table's icon button goes with the table.
    expect(screen.getAllByRole("button", { name: "Delegate to a member" })).toHaveLength(1);
    expect(await openModal()).toBeInTheDocument();
  });

  it("shows the empty table, with no card, to someone who may not delegate", () => {
    renderForm({ delegations: [], canGive: false });

    expect(screen.getByText("Not delegated yet.")).toBeInTheDocument();
    expect(screen.queryByText("Not delegated yet")).toBeNull();
    expect(screen.queryByRole("button", { name: "Delegate to a member" })).toBeNull();
  });

  it("keeps the table, not the card, once the only delegation is removed", () => {
    renderForm({ delegations: [SAMPLE_REMOVED_DELEGATION] });

    const table = screen.getByRole("table");

    expect(within(table).getByText(SAMPLE_REMOVED_DELEGATION.name)).toBeInTheDocument();
    expect(within(table).getByText("Removed")).toBeInTheDocument();
    expect(screen.queryByText("Not delegated yet")).toBeNull();
  });

  it.each([
    ["the card's button", []],
    ["the table's icon button", [SAMPLE_DELEGATION]],
  ] as const)(
    "says there is nobody to delegate to, from %s, when nobody else can be offered",
    async (_way, delegations) => {
      renderForm({ delegations: [...delegations], choices: [] });

      const button = screen.getByRole("button", { name: "Delegate to a member" });
      await userEvent.click(button);
      const dialog = await screen.findByRole("dialog", {
        name: `Delegate ${FLAGGING_MITIGATION.id}`,
      });

      expect(within(dialog).getByRole("status")).toHaveTextContent("Nobody to delegate to");
      expect(dialog).toHaveTextContent(
        "Nobody else in the organisation can be delegated this mitigation. An administrator can invite someone to join the organisation.",
      );
      expect(within(dialog).queryByRole("combobox", { name: "Member" })).toBeNull();

      await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(button).toHaveFocus());
    },
  );

  it("delegates it through a modal, which closes once it is saved", async () => {
    const { onGive } = renderForm();

    const dialog = await openModal();
    await fillIn(dialog);
    await userEvent.click(within(dialog).getByRole("button", { name: "Delegate" }));

    expect(onGive).toHaveBeenCalledWith(SAMPLE_MEMBER_CHOICES[0]?.membership_id, "Runs it.");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    // The page says it was delegated, under its title; the modal does not.
    expect(screen.queryByText("Delegated")).not.toBeInTheDocument();
  });

  it("opens with the member field focused but its list closed", async () => {
    renderForm();

    const dialog = within(await openModal());
    const member = dialog.getByRole("combobox", { name: "Member" });

    await waitFor(() => expect(member).toHaveFocus());
    expect(member).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("option", { name: PRIYA })).toBeNull();
  });

  it("marks both fields required, with no helper text under the ask", async () => {
    renderForm();

    const dialog = within(await openModal());

    expect(dialog.getByRole("combobox", { name: "Member" })).toBeRequired();
    const ask = dialog.getByRole("textbox", { name: "Delegation ask" });
    expect(ask).toBeRequired();
    expect(ask).not.toHaveAccessibleDescription();
  });

  it("lets Delegate be pressed with nothing filled in, and says what is missing", async () => {
    const { onGive } = renderForm();

    const dialog = within(await openModal());
    const send = dialog.getByRole("button", { name: "Delegate" });
    expect(send).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.click(send);

    expect(onGive).not.toHaveBeenCalled();
    expect(await dialog.findByText("Choose a member.")).toBeInTheDocument();
    expect(dialog.getByText("Write the delegation ask.")).toBeInTheDocument();
    // The count is one line under the modal's title, above the fields, and
    // takes focus, so the person reads down into what needs fixing.
    const problems = dialog.getByTestId("form-status-narrow");
    expect(problems).toHaveTextContent(
      "Please check the highlighted fields. 2 fields need attention.",
    );
    await waitFor(() => expect(problems).toHaveFocus());
    expect(
      problems.compareDocumentPosition(dialog.getByRole("combobox", { name: "Member" })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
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

  it("removes access from the row's menu only once it is confirmed", async () => {
    const { onRemoveAccess } = renderForm();

    const dialog = await chooseRemoveAccess("Sam Rivers");

    expect(onRemoveAccess).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent(/Sam Rivers will no longer be able to read MIT-001/);
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove access" }));

    expect(onRemoveAccess).toHaveBeenCalledTimes(1);
    expect(onRemoveAccess).toHaveBeenCalledWith(SAMPLE_DELEGATION);
  });

  it("sends nothing when the removal is not confirmed", async () => {
    const { onRemoveAccess } = renderForm();

    const dialog = await chooseRemoveAccess("Sam Rivers");
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep access" }));

    expect(onRemoveAccess).not.toHaveBeenCalled();
  });

  it("says why a removal failed, below the table", () => {
    renderForm({ error: "Somebody changed this safety file." });

    expect(screen.getByRole("alert")).toHaveTextContent("Somebody changed this safety file.");
  });

  it("offers neither delegating nor removing access to someone who may not", () => {
    renderForm({ canGive: false, delegations: EVERYONE });

    expect(screen.getByText("Sam Rivers")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delegate to a member" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Actions for/ })).toBeNull();
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
  });
});
