import { Box, Stack } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import type { MitigationDetail as MitigationDetailData } from "../api/types";
import IconTextButton from "../components/button/IconTextButton";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import AssignMitigationForm from "../components/safety/AssignMitigationForm";
import AuditTrailTable from "../components/safety/AuditTrailTable";
import { usePageSublink } from "../components/navigation";
import MitigationDetail from "../components/safety/MitigationDetail";
import { BodyText, Heading, PageHeader } from "../components/typography";
import {
  getMitigation,
  giveMitigation,
  hazardVersion,
  isConflict,
  isNotFound,
  narrativeReadingOf,
  takeBackMitigation,
} from "../lib/safety";

const NOT_FOUND = "That mitigation does not exist, or you do not have access to it.";
const CONFLICT =
  "Somebody changed this safety file after you opened it. Nothing was saved. Reload the page and try again.";

/** Why a give or take back failed, in words the CSO can act on. */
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
        <Box role="alert">
          <StateMessage
            icon={<IconAlertCircle />}
            colour="alert"
            title="Could not load that mitigation"
            description={error}
          />
        </Box>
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
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function change(write: () => Promise<unknown>) {
    setSaving(true);
    setFailure(null);
    try {
      await write();
      await reload();
    } catch (reason: unknown) {
      setFailure(failureOf(reason));
    } finally {
      setSaving(false);
    }
  }

  function give(membershipId: string, reason: string) {
    void change(() =>
      giveMitigation(slug, mitigation.id, {
        membership_id: membershipId,
        reason,
        expected_head: data.head_sha,
      }),
    );
  }

  function takeBack(membershipId: string) {
    const person = data.members.find((item) => item.membership_id === membershipId);
    void change(() =>
      takeBackMitigation(slug, mitigation.id, membershipId, {
        reason: `Taken back from ${person?.name ?? "a member"} on the mitigation's page.`,
        expected_head: data.head_sha,
      }),
    );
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
          <Box role="alert">
            <StateMessage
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
          </Box>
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

        {(data.can_give || data.members.length > 0) && (
          <AssignMitigationForm
            mitigation={mitigation}
            members={data.members}
            choices={data.member_choices}
            canGive={data.can_give}
            onGive={give}
            onTakeBack={takeBack}
            saving={saving}
            error={failure}
          />
        )}

        <Stack gap="xs">
          <Heading>Mitigation history</Heading>
          <AuditTrailTable history={data.history} label="Mitigation history" />
        </Stack>

        <BodyText>This is recorded evidence, not approval to deploy.</BodyText>
      </Stack>
    </Box>
  );
}
