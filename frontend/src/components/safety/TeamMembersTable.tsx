/**
 * TeamMembersTable Component
 *
 * The mitigation members on a safety file's team, as a table, for the
 * Clinical safety team page. It matches the Delegation table on a
 * mitigation's page, seen from the team's side: one row per member.
 *
 * - **Each row** names the member, their email, the mitigations they can
 *   read now, and whether they are still a member of the organisation.
 * - **A member with no mitigation now** stays listed, with "None": they
 *   stay on the team until someone removes them from it.
 * - **Someone who has left** is badged "Left organisation": the record
 *   still names them, but it gives no access.
 * - **Removing access** is rare, so it is in a menu at the end of the row,
 *   one item for each mitigation, and asks for confirmation before
 *   anything is sent. Only a reader who may remove access sees the menu:
 *   a CSO on the team or an organisation administrator, who cannot open a
 *   mitigation's page, so does it here.
 *
 * @example
 * ```tsx
 * <TeamMembersTable
 *   members={detail.members}
 *   canRemoveAccess={detail.can_take_back}
 *   onRemoveAccess={removeAccess}
 *   error={failure}
 * />
 * ```
 */

import { useState } from "react";
import { Stack } from "@mantine/core";
import { ActiveStatusBadge } from "@/components/badge";
import { ConfirmModal } from "@/components/confirm-modal";
import EllipsisMenu from "@/components/ellipsis-menu/EllipsisMenu";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { BodyText, ErrorMessage, Heading } from "@/components/typography";
import type { TeamMemberStatus } from "@/lib/safety";

/** A member and one of their mitigations, waiting for the removal to be confirmed. */
interface Removal {
  member: TeamMemberStatus;
  mitigationId: string;
}

export interface TeamMembersTableProps {
  /** The file's mitigation members, each with the mitigations they can read now. */
  members: TeamMemberStatus[];
  /** Whether the reader may remove a member's access: a CSO on the team or an administrator. */
  canRemoveAccess: boolean;
  /** Removes the member's access to one mitigation, once confirmed. */
  onRemoveAccess: (member: TeamMemberStatus, mitigationId: string) => Promise<void>;
  /** Why the last removal failed, shown under the table. */
  error?: string | null;
}

export default function TeamMembersTable({
  members,
  canRemoveAccess,
  onRemoveAccess,
  error = null,
}: TeamMembersTableProps) {
  const [removing, setRemoving] = useState<Removal | null>(null);
  const columns: Column<TeamMemberStatus>[] = [
    { header: "Member", render: (row) => row.name, accessor: (row) => row.name },
    { header: "Email", render: (row) => row.email, accessor: (row) => row.email },
    {
      header: "Mitigations",
      render: (row) => (row.mitigations.length > 0 ? row.mitigations.join(", ") : "None"),
    },
    {
      header: "Membership",
      render: (row) => (
        <ActiveStatusBadge active={row.current} inactiveLabel="Left organisation" />
      ),
    },
  ];

  if (canRemoveAccess) {
    // An empty heading marks the row's action, which a narrow card shows
    // in its corner. A member with no mitigation, or who has left the
    // organisation, has no access to remove.
    columns.push({
      header: "",
      render: (row) =>
        row.mitigations.length === 0 || !row.current ? null : (
          <EllipsisMenu
            aria-label={`Actions for ${row.name}`}
            items={row.mitigations.map((mitigationId) => ({
              label: `Remove access to ${mitigationId}`,
              color: "var(--alert-color)",
              onClick: () => setRemoving({ member: row, mitigationId }),
            }))}
          />
        ),
    });
  }

  return (
    <Stack gap="md">
      <Heading>Mitigation members</Heading>
      <BodyText>
        Each member reads only the mitigations listed, and nothing else in this safety file.
      </BodyText>
      <DataTable<TeamMemberStatus>
        data={members}
        columns={columns}
        getRowKey={(row) => row.membership_id}
        emptyMessage="No mitigation members yet."
        label="Mitigation members"
      />
      {error && (
        <div role="alert">
          <ErrorMessage>{error}</ErrorMessage>
        </div>
      )}
      {canRemoveAccess && (
        <ConfirmModal
          opened={removing !== null}
          onClose={() => setRemoving(null)}
          onAccept={async () => {
            if (removing) await onRemoveAccess(removing.member, removing.mitigationId);
          }}
          title={`Remove access to ${removing?.mitigationId ?? "the mitigation"}?`}
          acceptLabel="Remove access"
          submittingLabel="Removing…"
          cancelLabel="Keep access"
          destructive
        >
          {removing?.member.name} will no longer be able to read {removing?.mitigationId}. They
          stay on this file&apos;s team.
        </ConfirmModal>
      )}
    </Stack>
  );
}
