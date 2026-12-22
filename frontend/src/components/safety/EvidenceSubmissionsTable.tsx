/**
 * EvidenceSubmissionsTable Component
 *
 * Every evidence submission on one mitigation, newest first (ADR 0018):
 * who sent it, when, where it stands and, on a returned one, the CSO's
 * reason. Members working on the same mitigation see each other's, as
 * the CSO does.
 *
 * - **Opening a row shows the submission in full**, in a pop-up: the
 *   statement and every reference exactly as typed, and who decided it.
 *   A reference is plain text, never a link, even when it is a web
 *   address: nothing a member types becomes something to follow.
 * - **A waiting submission whose sender has lost access** says so beside
 *   its badge, since a CSO may still decide it.
 *
 * @example
 * ```tsx
 * <EvidenceSubmissionsTable mitigationId="MIT-001" submissions={data.submissions} />
 * ```
 */

import { useState } from "react";
import { Stack } from "@mantine/core";

import ButtonPair from "@/components/button/ButtonPair";
import { PopUpModal } from "@/components/page-message";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { BodyText, BodyTextBold, BodyTextInline, Heading } from "@/components/typography";
import type { EvidenceSubmission } from "@/lib/safety";

import EvidenceStandingBadge from "./EvidenceStandingBadge";

/** A recorded moment, in British style, with the moment itself kept in the markup. */
function Moment({ value }: { value: string }) {
  const moment = new Date(value);
  if (!Number.isFinite(moment.getTime())) return <>{value}</>;

  return (
    <time dateTime={value}>
      {moment.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
    </time>
  );
}

/** What the badge alone does not say: that a waiting submission's sender has lost access. */
function Standing({ submission }: { submission: EvidenceSubmission }) {
  return (
    <Stack gap={4} align="flex-start">
      <EvidenceStandingBadge standing={submission.standing} />
      {submission.standing === "waiting" && !submission.sender_has_access && (
        <BodyTextInline>No longer has access</BodyTextInline>
      )}
    </Stack>
  );
}

function Details({ submission }: { submission: EvidenceSubmission }) {
  return (
    <Stack gap="md">
      <Standing submission={submission} />
      <BodyText>
        Sent by {submission.name}, {submission.email}, on{" "}
        <Moment value={submission.submitted_at} />.
      </BodyText>
      <Stack gap={4}>
        <BodyTextBold>Evidence</BodyTextBold>
        <BodyText preserveLines>{submission.statement}</BodyText>
      </Stack>
      <Stack gap={4}>
        <BodyTextBold>References</BodyTextBold>
        {submission.references.length === 0 ? (
          <BodyText>None given.</BodyText>
        ) : (
          submission.references.map((reference, index) => (
            // Two references may read the same.
            <BodyText key={index}>{reference}</BodyText>
          ))
        )}
      </Stack>
      {submission.decided_by && submission.decided_at && (
        <Stack gap={4}>
          <BodyTextBold>
            {submission.standing === "verified" ? "Verified" : "Returned"}
          </BodyTextBold>
          <BodyText>
            By {submission.decided_by}, on <Moment value={submission.decided_at} />.
          </BodyText>
          {submission.reason && <BodyText preserveLines>{submission.reason}</BodyText>}
        </Stack>
      )}
    </Stack>
  );
}

export interface EvidenceSubmissionsTableProps {
  /** The mitigation the submissions are for. */
  mitigationId: string;
  /** Every submission on it, newest first, as the server sends them. */
  submissions: EvidenceSubmission[];
}

export default function EvidenceSubmissionsTable({
  mitigationId,
  submissions,
}: EvidenceSubmissionsTableProps) {
  const [open, setOpen] = useState<EvidenceSubmission | null>(null);

  const columns: Column<EvidenceSubmission>[] = [
    { header: "Member", render: (row) => row.name, accessor: (row) => row.name },
    {
      header: "Sent",
      render: (row) => <Moment value={row.submitted_at} />,
      accessor: (row) => row.submitted_at,
    },
    {
      header: "Outcome",
      render: (row) => <Standing submission={row} />,
      accessor: (row) => row.standing,
    },
    { header: "Reason", render: (row) => row.reason || "-" },
  ];

  return (
    <>
      <DataTable<EvidenceSubmission>
        data={submissions}
        columns={columns}
        getRowKey={(row) => row.id}
        onRowClick={setOpen}
        emptyMessage="No evidence sent yet."
        label={`Evidence submissions for ${mitigationId}`}
      />
      <PopUpModal
        opened={open !== null}
        onClose={() => setOpen(null)}
        withCloseButton={false}
        centered
        size="lg"
      >
        <Stack gap="md" py="md">
          {/* Mantine's modal title, so the dialog is named by our own heading. */}
          <PopUpModal.Title renderRoot={(props) => <div {...props} />}>
            <Heading>{`Evidence for ${mitigationId}`}</Heading>
          </PopUpModal.Title>
          {open && <Details submission={open} />}
          <ButtonPair acceptLabel="Close" onAccept={() => setOpen(null)} />
        </Stack>
      </PopUpModal>
    </>
  );
}
