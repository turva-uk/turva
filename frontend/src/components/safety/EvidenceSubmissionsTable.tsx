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
 * - **A CSO on the team decides the waiting one** from a menu at the end
 *   of its row, shown only where the server says the reader may decide
 *   it. **Verify** asks for confirmation, saying what it records and that
 *   Turva has not checked the control. **Return** asks for a reason, which
 *   the member sees. Either way, a refusal keeps the pop-up open and says
 *   why, and a success closes it for the page to say what happened.
 *
 * @example
 * ```tsx
 * <EvidenceSubmissionsTable mitigationId="MIT-001" submissions={data.submissions} />
 * ```
 */

import { useState } from "react";
import { Stack } from "@mantine/core";

import ButtonPair from "@/components/button/ButtonPair";
import { ConfirmModal } from "@/components/confirm-modal";
import EllipsisMenu from "@/components/ellipsis-menu/EllipsisMenu";
import { FormStatusNarrow, useFormContext } from "@/components/form/Form";
import type { FormSubmitResult } from "@/components/form/Form";
import TextAreaField from "@/components/form/TextAreaField";
import { FormModal } from "@/components/form-modal";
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

/** The longest return reason the server takes. */
const REASON_LIMIT = 2000;

/** What the Return pop-up sends. */
export interface ReturnValues {
  reason: string;
}

function ReasonField() {
  const { methods } = useFormContext<ReturnValues>();

  return (
    <TextAreaField
      label="Reason"
      description="What the member needs to change or add. They see it on their page."
      required
      data-autofocus
      autosize
      minRows={3}
      {...methods.register("reason", {
        validate: (value) => value.trim().length > 0 || "Write why it is being returned.",
        maxLength: {
          value: REASON_LIMIT,
          message: `Keep the reason to ${REASON_LIMIT.toLocaleString("en-GB")} characters.`,
        },
      })}
      error={methods.formState.errors.reason?.message}
    />
  );
}

export interface EvidenceSubmissionsTableProps {
  /** The mitigation the submissions are for. */
  mitigationId: string;
  /** Every submission on it, newest first, as the server sends them. */
  submissions: EvidenceSubmission[];
  /**
   * Verifies a submission, once confirmed. It settles with null on
   * success, or with why it failed, which keeps the pop-up open.
   */
  onVerify?: (submission: EvidenceSubmission) => Promise<string | null>;
  /** Returns a submission with the reason given, and says how it went. */
  onReturn?: (
    submission: EvidenceSubmission,
    reason: string,
  ) => Promise<FormSubmitResult<ReturnValues>>;
}

export default function EvidenceSubmissionsTable({
  mitigationId,
  submissions,
  onVerify,
  onReturn,
}: EvidenceSubmissionsTableProps) {
  const [open, setOpen] = useState<EvidenceSubmission | null>(null);
  const [verifying, setVerifying] = useState<EvidenceSubmission | null>(null);
  const [verifyFailure, setVerifyFailure] = useState<string | null>(null);
  const [returning, setReturning] = useState<EvidenceSubmission | null>(null);
  const decides = !!onVerify && !!onReturn && submissions.some((row) => row.can_decide);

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

  if (decides) {
    // An empty heading marks the row's action, which a narrow card shows
    // in its corner. Only a submission the server says may be decided
    // has one.
    columns.push({
      header: "",
      render: (row) =>
        !row.can_decide ? null : (
          <EllipsisMenu
            aria-label={`Actions for ${row.name}'s evidence`}
            items={[
              {
                label: "Verify",
                onClick: () => {
                  setVerifyFailure(null);
                  setVerifying(row);
                },
              },
              { label: "Return", onClick: () => setReturning(row) },
            ]}
          />
        ),
    });
  }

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
      {decides && onVerify && (
        <ConfirmModal
          opened={verifying !== null}
          onClose={() => setVerifying(null)}
          onAccept={async () => {
            if (!verifying) return;
            setVerifyFailure(null);
            const failure = await onVerify(verifying);
            if (failure) {
              setVerifyFailure(failure);
              // Keeps the pop-up open, with the reason beneath its question.
              throw new Error(failure);
            }
          }}
          title={`Verify the evidence for ${mitigationId}?`}
          acceptLabel="Verify"
          submittingLabel="Verifying…"
          cancelLabel="Cancel"
          destructive={false}
          field={verifyFailure ? <FormStatusNarrow message={verifyFailure} /> : null}
        >
          {mitigationId} will read verified, with {verifying?.name}&apos;s statement and
          references as its evidence, recorded as your judgement. Turva has not checked that the
          control works. No hazard&apos;s scores change.
        </ConfirmModal>
      )}
      {decides && onReturn && (
        <FormModal<ReturnValues>
          // A new submission is a new, blank reason.
          key={returning?.id ?? "none"}
          opened={returning !== null}
          onClose={() => setReturning(null)}
          title={`Return the evidence for ${mitigationId}`}
          intro={`${returning?.name ?? "The member"} sees your reason on their page, and can send new evidence. ${mitigationId} does not change.`}
          defaultValues={{ reason: "" }}
          onSubmit={(values) =>
            returning
              ? onReturn(returning, values.reason.trim())
              : Promise.resolve({
                  state: "error",
                  message: { title: "Not returned", description: "Nothing was chosen." },
                })
          }
          submitLabel="Return"
          submittingLabel="Returning…"
          closeOnSuccess
        >
          <ReasonField />
        </FormModal>
      )}
    </>
  );
}
