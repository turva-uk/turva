/**
 * TeamMembersTable Component Tests
 *
 * The Clinical safety team page's mitigation members, as a table: one row
 * per member, with their mitigations and whether they are still in the
 * organisation. A reader who may remove access does it from a row's
 * menu, one mitigation at a time, after confirming; anyone else only
 * reads the table.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import { SAMPLE_TEAM_MEMBERS } from "@/test/safetyFile";
import TeamMembersTable, { type TeamMembersTableProps } from "./TeamMembersTable";

function renderTable(props: Partial<TeamMembersTableProps> = {}) {
  const onRemoveAccess = vi.fn(async () => undefined);
  renderWithMantine(
    <TeamMembersTable
      members={SAMPLE_TEAM_MEMBERS}
      canRemoveAccess
      onRemoveAccess={onRemoveAccess}
      {...props}
    />,
  );

  return { onRemoveAccess };
}

async function chooseRemoveAccess(name: string, mitigationId: string) {
  await userEvent.click(screen.getByRole("button", { name: `Actions for ${name}` }));
  await userEvent.click(
    await screen.findByRole("menuitem", { name: `Remove access to ${mitigationId}` }),
  );

  return screen.findByRole("dialog", { name: `Remove access to ${mitigationId}?` });
}

describe("TeamMembersTable", () => {
  it("lists each member with their mitigations and membership", () => {
    renderTable();

    const table = screen.getByRole("table", { name: "Mitigation members" });
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent?.trim());
    expect(headers).toEqual(["Member", "Email", "Mitigations", "Membership", ""]);

    const [, sam, joseph, amira] = within(table).getAllByRole("row");
    expect(sam).toHaveTextContent("Sam Rivers");
    expect(sam).toHaveTextContent("MIT-001, MIT-002");
    expect(sam).toHaveTextContent("Active");
    expect(joseph).toHaveTextContent("Left organisation");
    expect(amira).toHaveTextContent("None");
  });

  it("offers one removal for each mitigation, and none for a member with none", async () => {
    renderTable();

    // Someone who left the organisation reaches nothing, as their badge says.
    expect(screen.queryByRole("button", { name: "Actions for Joseph Okafor" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Actions for Sam Rivers" }));

    expect(
      (await screen.findAllByRole("menuitem")).map((item) => item.textContent?.trim()),
    ).toEqual(["Remove access to MIT-001", "Remove access to MIT-002"]);
    expect(screen.queryByRole("button", { name: "Actions for Amira Hassan" })).toBeNull();
  });

  it("removes access to one mitigation only once it is confirmed", async () => {
    const { onRemoveAccess } = renderTable();

    const dialog = await chooseRemoveAccess("Sam Rivers", "MIT-002");

    expect(onRemoveAccess).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent(
      "Sam Rivers will no longer be able to read MIT-002. They stay on this file's team.",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove access" }));

    expect(onRemoveAccess).toHaveBeenCalledOnce();
    expect(onRemoveAccess).toHaveBeenCalledWith(SAMPLE_TEAM_MEMBERS[0], "MIT-002");
  });

  it("sends nothing when the removal is not confirmed", async () => {
    const { onRemoveAccess } = renderTable();

    const dialog = await chooseRemoveAccess("Sam Rivers", "MIT-001");
    await userEvent.click(within(dialog).getByRole("button", { name: "Keep access" }));

    expect(onRemoveAccess).not.toHaveBeenCalled();
  });

  it("says why a removal failed, below the table", () => {
    renderTable({ error: "Somebody changed this safety file." });

    expect(screen.getByRole("alert")).toHaveTextContent("Somebody changed this safety file.");
  });

  it("offers no removal to someone who may not remove access", () => {
    renderTable({ canRemoveAccess: false });

    expect(screen.getByText("Sam Rivers")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Actions for/ })).toBeNull();
    const headers = within(screen.getByRole("table", { name: "Mitigation members" }))
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent?.trim());
    expect(headers).toEqual(["Member", "Email", "Mitigations", "Membership"]);
  });
});
