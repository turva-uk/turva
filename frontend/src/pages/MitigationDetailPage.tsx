import { Box, Stack } from "@mantine/core";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import type { MitigationDetail as MitigationDetailData } from "../api/types";
import IconTextButton from "../components/button/IconTextButton";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import AuditTrailTable from "../components/safety/AuditTrailTable";
import { usePageSublink } from "../components/navigation";
import MitigationDetail from "../components/safety/MitigationDetail";
import { BodyText, Heading, PageHeader } from "../components/typography";
import { getMitigation, hazardVersion, isNotFound, narrativeReadingOf } from "../lib/safety";

const NOT_FOUND = "That mitigation does not exist, or you do not have access to it.";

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

  useEffect(() => {
    const controller = new AbortController();

    getMitigation(slug, mitigationId, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setData(loaded);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (isNotFound(reason)) setError(NOT_FOUND);
        else setError(reason instanceof ApiError ? reason.message : "Something went wrong.");
      });

    return () => controller.abort();
  }, [slug, mitigationId]);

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

  return <Mitigation data={data} slug={slug} />;
}

function Mitigation({ data, slug }: { data: MitigationDetailData; slug: string }) {
  const navigate = useNavigate();
  const { mitigation, safety_file: file } = data;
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

        <Stack gap="xs">
          <Heading>Mitigation history</Heading>
          <AuditTrailTable history={data.history} label="Mitigation history" />
        </Stack>

        <BodyText>This is recorded evidence, not approval to deploy.</BodyText>
      </Stack>
    </Box>
  );
}
