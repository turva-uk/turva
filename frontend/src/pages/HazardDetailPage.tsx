import { Box, Group, Stack } from "@mantine/core";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import type { HazardDetail as HazardDetailData, HazardOptions } from "../api/types";
import ActionCard from "../components/action-card";
import { ExtraButton, IconTextButton } from "../components/button";
import { IconAlertCircle, IconShieldPlus } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import AuditTrailTable from "../components/safety/AuditTrailTable";
import HazardDetail from "../components/safety/HazardDetail";
import { BodyText, Heading, PageHeader } from "../components/typography";
import { usePageSublink } from "../components/navigation";
import {
  getHazard,
  hazardOptions,
  hazardVersion,
  isNotFound,
  narrativeReadingOf,
} from "../lib/safety";

const NOT_FOUND = "That hazard does not exist, or you do not have access to it.";

export function HazardDetailPage() {
  const { slug = "", hazardId = "" } = useParams();
  return (
    <OpenedHazard key={JSON.stringify([slug, hazardId])} slug={slug} hazardId={hazardId} />
  );
}

function OpenedHazard({ slug, hazardId }: { slug: string; hazardId: string }) {
  const [data, setData] = useState<HazardDetailData | null>(null);
  const [options, setOptions] = useState<HazardOptions | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    getHazard(slug, hazardId, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setData(loaded);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (isNotFound(reason)) setError(NOT_FOUND);
        else setError(reason instanceof ApiError ? reason.message : "Something went wrong.");
      });
    // The scores' words. Without them each score shows as its number, so a
    // failure here does not stop the hazard showing.
    hazardOptions(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setOptions(loaded);
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [slug, hazardId]);

  // The side bar shows where the hazard sits: its file, the file's
  // hazards, then the hazard itself, marked as the page open.
  const filePath = `/safety-files/${slug}`;
  usePageSublink(
    data
      ? [
          { parent: "/safety-files", to: filePath, label: data.safety_file.name },
          { parent: filePath, to: `${filePath}/hazards`, label: "Hazards" },
          {
            parent: `${filePath}/hazards`,
            to: `${filePath}/hazards/${data.hazard.id}`,
            label: data.hazard.id,
          },
        ]
      : null,
  );

  if (error) {
    return (
      <Stack>
        <PageHeader title="Hazard" />
        <Box role="alert">
          <StateMessage
            icon={<IconAlertCircle />}
            colour="alert"
            title="Could not load that hazard"
            description={error}
          />
        </Box>
      </Stack>
    );
  }
  if (!data) return <PageSpinner label="Loading the hazard" />;

  return <Hazard data={data} options={options} slug={slug} />;
}

function Hazard({
  data,
  options,
  slug,
}: {
  data: HazardDetailData;
  options: HazardOptions | undefined;
  slug: string;
}) {
  const navigate = useNavigate();
  const { hazard } = data;
  const recordMitigation = () =>
    void navigate(`/safety-files/${slug}/mitigations/new?hazard=${hazard.id}`);

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader
          title={`${hazard.id}: ${hazard.title}`}
          action={
            data.can_edit ? (
              <IconTextButton
                icon="pencil"
                label="Edit hazard"
                onClick={() => void navigate(`/safety-files/${slug}/hazards/${hazard.id}/edit`)}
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

        <HazardDetail
          hazard={hazard}
          narrative={narrativeReadingOf(data.narrative_reading)}
          slug={slug}
          mitigations={data.mitigations}
          options={options}
          showTitle={false}
          ownerName={data.owner_name}
          version={hazardVersion(data.history)}
          reference={data.head_sha}
          onSelectMitigation={(mitigation) =>
            void navigate(`/safety-files/${slug}/mitigations/${mitigation.id}`)
          }
          onSelectSource={(reference) => {
            // SRC-001/EXT-001/C-001 is the item's own page under its source.
            const [source, extraction, item] = reference.ref.split("/");
            void navigate(
              `/safety-files/${slug}/sources/${source}/extractions/${extraction}/${item}`,
            );
          }}
          mitigationAction={
            data.can_edit ? (
              <Group justify="flex-end">
                <ExtraButton
                  aria-label="Record a mitigation for this hazard"
                  icon={<IconShieldPlus />}
                  onClick={recordMitigation}
                />
              </Group>
            ) : undefined
          }
          mitigationEmptyAction={
            data.can_edit ? (
              <ActionCard
                icon={<IconShieldPlus />}
                title="No mitigations linked yet"
                subtitle="Record a mitigation that controls this hazard."
                buttonLabel="Record a mitigation for this hazard"
                onClick={recordMitigation}
              />
            ) : undefined
          }
        />

        <Stack gap="xs">
          <Heading>Hazard history</Heading>
          <AuditTrailTable history={data.history} label="Hazard history" />
        </Stack>

        <BodyText>
          This is recorded evidence, not confirmation that the system is safe.
        </BodyText>
      </Stack>
    </Box>
  );
}
