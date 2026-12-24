import { Box, Stack } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import type {
  EvidenceSubmission,
  MitigationDelegation,
  MitigationDetail as MitigationDetailData,
} from "../api/types";
import IconTextButton from "../components/button/IconTextButton";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { PageStateMessage } from "../components/page-message";
import type { FormSubmitResult } from "../components/form/Form";
import AssignMitigationForm, {
  type DelegationValues,
} from "../components/safety/AssignMitigationForm";
import AuditTrailTable from "../components/safety/AuditTrailTable";
import EvidenceSubmissionsTable, {
  type ReturnValues,
} from "../components/safety/EvidenceSubmissionsTable";
import { usePageSublink } from "../components/navigation";
import { useReplaceableMessage } from "../components/page-message";
import MitigationDetail from "../components/safety/MitigationDetail";
import { Heading, PageHeader } from "../components/typography";
import {
  getMitigation,
  giveMitigation,
  hazardVersion,
  isConflict,
  isNotFound,
  narrativeReadingOf,
  returnEvidence,
  takeBackMitigation,
  verifyEvidence,
} from "../lib/safety";
import { apiFailure } from "../lib/forms";
import { inboxChanged } from "../lib/inbox";

const NOT_FOUND = "That mitigation does not exist, or you do not have access to it.";
const CONFLICT =
  "Somebody changed this safety file after you opened it. Nothing was saved. Reload the page and try again.";

/** Why a give, take back, verify or return failed, in words the CSO can act on. */
function failureOf(reason: unknown): string {
  if (isConflict(reason)) return CONFLICT;

  return reason instanceof ApiError
    ? reason.message
    : "Something went wrong. Nothing was saved.";
}

export function MitigationDetailPage() {
  const { slug = "", mitigationId = "" } = useParams();
  return (
    <OpenedMitigation
      key={JSON.stringify([slug, mitigationId])}
      slug={slug}
      mitigationId={mitigationId}
    />
  );
}

function OpenedMitigation({ slug, mitigationId }: { slug: string; mitigationId: string }) {
  const [data, setData] = useState<MitigationDetailData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) =>
      getMitigation(slug, mitigationId, signal)
        .then((loaded) => {
          if (!signal?.aborted) setData(loaded);
        })
        .catch((reason: unknown) => {
          if (signal?.aborted) return;
          if (isNotFound(reason)) setError(NOT_FOUND);
          else setError(reason instanceof ApiError ? reason.message : "Something went wrong.");
        }),
    [slug, mitigationId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);

    return () => controller.abort();
  }, [load]);

  if (error) {
    return (
      <Stack>
        <PageHeader title="Mitigation" />
        <PageStateMessage
          role="alert"
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load that mitigation"
          description={error}
        />
      </Stack>
    );
  }
  if (!data) return <PageSpinner label="Loading the mitigation" />;

  return <Mitigation data={data} slug={slug} reload={load} />;
}

function Mitigation({
  data,
  slug,
  reload,
}: {
  data: MitigationDetailData;
  slug: string;
  reload: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const { mitigation, safety_file: file } = data;
  const [failure, setFailure] = useState<string | null>(null);
  // One message under the title, for the latest delegation or removal.
  const showOutcome = useReplaceableMessage();

  /**
   * Delegates it, then reads the page again. A success closes the modal and
   * is said under the page's title, once the table already shows it.
   */
  async function give(
    membershipId: string,
    reason: string,
  ): Promise<FormSubmitResult<DelegationValues>> {
    const person = data.member_choices.find((item) => item.membership_id === membershipId);
    showOutcome(null);

    try {
      await giveMitigation(slug, mitigation.id, {
        membership_id: membershipId,
        reason,
        expected_head: data.head_sha,
      });
    } catch (failed: unknown) {
      return failed instanceof ApiError && !isConflict(failed)
        ? apiFailure<DelegationValues>(failed, "Not delegated", ["membership_id", "reason"])
        : {
            state: "error",
            message: { title: "Not delegated", description: failureOf(failed) },
          };
    }

    await reload();
    const message = {
      title: "Delegated",
      description: `${person?.name ?? "The member"} can now read ${mitigation.id}, and nothing else in this safety file.`,
    };
    showOutcome({ variant: "success", ...message });

    return { state: "success", message };
  }

  /**
   * Removes access once confirmed, then reads the page again, and says so
   * under the page's title once the table shows it. A failure shows below
   * the table.
   */
  async function removeAccess(delegation: MitigationDelegation) {
    setFailure(null);
    showOutcome(null);

    try {
      await takeBackMitigation(slug, mitigation.id, delegation.membership_id, {
        reason: `Access removed for ${delegation.name} on the mitigation's page.`,
        expected_head: data.head_sha,
      });
    } catch (failed: unknown) {
      setFailure(failureOf(failed));

      return;
    }

    await reload();
    showOutcome({
      variant: "success",
      title: "Access removed",
      description: `${delegation.name} can no longer read ${mitigation.id}. Their delegation stays in this table, marked as removed.`,
    });
  }

  /**
   * Verifies a waiting submission, once confirmed, then reads the page
   * again, so the mitigation shows its new status and evidence before the
   * page says so. A failure is handed back for the pop-up to show.
   */
  async function verify(submission: EvidenceSubmission): Promise<string | null> {
    showOutcome(null);

    try {
      await verifyEvidence(slug, mitigation.id, submission.id, {
        expected_head: data.head_sha,
      });
    } catch (failed: unknown) {
      return failureOf(failed);
    }

    await reload();
    // A decided submission leaves the inbox, so the envelope asks again.
    inboxChanged();
    showOutcome({
      variant: "success",
      title: "Verified",
      description: `${mitigation.id} now reads verified, with ${submission.name}'s evidence, recorded as your judgement.`,
    });

    return null;
  }

  /** Returns a waiting submission with a reason, then reads the page again and says so. */
  async function giveBack(
    submission: EvidenceSubmission,
    reason: string,
  ): Promise<FormSubmitResult<ReturnValues>> {
    showOutcome(null);

    try {
      await returnEvidence(slug, mitigation.id, submission.id, {
        reason,
        expected_head: data.head_sha,
      });
    } catch (failed: unknown) {
      return failed instanceof ApiError && !isConflict(failed)
        ? apiFailure<ReturnValues>(failed, "Not returned", ["reason"])
        : {
            state: "error",
            message: { title: "Not returned", description: failureOf(failed) },
          };
    }

    await reload();
    inboxChanged();
    const message = {
      title: "Returned",
      description: `${submission.name} can see your reason on their page. ${mitigation.id} has not changed.`,
    };
    showOutcome({ variant: "success", ...message });

    return { state: "success", message };
  }
  const filePath = `/safety-files/${slug}`;

  // The side bar shows where the mitigation sits: its file, the file's
  // mitigations, then the mitigation itself, marked as the page open.
  usePageSublink([
    { parent: "/safety-files", to: filePath, label: file.name },
    { parent: filePath, to: `${filePath}/mitigations`, label: "Mitigations" },
    {
      parent: `${filePath}/mitigations`,
      to: `${filePath}/mitigations/${mitigation.id}`,
      label: mitigation.id,
    },
  ]);

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader
          title={`${mitigation.id}: ${mitigation.title}`}
          action={
            data.can_edit ? (
              <IconTextButton
                icon="pencil"
                label="Edit mitigation"
                onClick={() =>
                  void navigate(`/safety-files/${slug}/mitigations/${mitigation.id}/edit`)
                }
              />
            ) : undefined
          }
        />

        {data.problems.length > 0 && (
          <PageStateMessage
            role="alert"
            icon={<IconAlertCircle />}
            colour="alert"
            title="This safety file does not validate"
            description={
              <ul>
                {data.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            }
          />
        )}

        <MitigationDetail
          mitigation={mitigation}
          narrative={narrativeReadingOf(data.narrative_reading)}
          slug={slug}
          hazards={data.hazards}
          ownerName={data.owner_name}
          version={hazardVersion(data.history)}
          reference={data.head_sha}
          showTitle={false}
          onSelectHazard={(hazard) =>
            void navigate(`/safety-files/${slug}/hazards/${hazard.id}`)
          }
        />

        {(data.can_give || data.delegations.length > 0) && (
          <AssignMitigationForm
            mitigation={mitigation}
            delegations={data.delegations}
            choices={data.member_choices}
            canGive={data.can_give}
            onGive={give}
            onRemoveAccess={removeAccess}
            error={failure}
          />
        )}

        {data.submissions.length > 0 && (
          <Stack gap="md">
            <Heading>Evidence submissions</Heading>
            <EvidenceSubmissionsTable
              mitigationId={mitigation.id}
              submissions={data.submissions}
              onVerify={verify}
              onReturn={giveBack}
            />
          </Stack>
        )}

        <Stack gap="xs">
          <Heading>Mitigation history</Heading>
          <AuditTrailTable history={data.history} label="Mitigation history" />
        </Stack>
      </Stack>
    </Box>
  );
}
