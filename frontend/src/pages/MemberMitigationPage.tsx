import { Box, Stack } from "@mantine/core";
import { useEffect } from "react";
import { useParams } from "react-router";

import { api } from "../api/client";

import type { DocumentReading, MemberMitigation } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import MitigationDetail from "../components/safety/MitigationDetail";
import { BodyText, Heading, PageHeader } from "../components/typography";
import { inboxChanged } from "../lib/inbox";

/**
 * A member's read carries no narrative: they are given the mitigation's
 * details alone, so the page draws no narrative section.
 */
const NO_NARRATIVE: DocumentReading = { available: true, blocks: [], unsupported: 0 };

const NOT_FOUND =
  "That mitigation was not given to you, or it has been taken back. Ask the CSO who gave it to you.";

/**
 * A member's read of one mitigation they were given (ADR 0015): that
 * mitigation and nothing else of the safety file, with what the CSO asked
 * them to do, left out when the ask is empty. The server decides; a
 * mitigation taken back answers as not found.
 */
export function MemberMitigationPage() {
  const { slug = "", mitigationId = "" } = useParams();
  const { data, error } = useApiResource<MemberMitigation>(
    `/safety-files/${encodeURIComponent(slug)}/mitigations/${encodeURIComponent(mitigationId)}/as-member/`,
    NOT_FOUND,
  );

  // Opening the mitigation is reading the notice of its delegation, so it
  // stops being new and leaves the envelope's count. A failed mark says
  // nothing: the page still works, and the next opening tries again.
  const loaded = data !== null;
  useEffect(() => {
    if (!loaded) return;

    api
      .post<void>(
        `/safety-files/${encodeURIComponent(slug)}/mitigations/${encodeURIComponent(mitigationId)}/as-member/seen/`,
      )
      .then(inboxChanged)
      .catch(() => undefined);
  }, [loaded, slug, mitigationId]);

  // Beneath "Safety files", as the file's own pages are, though the member
  // cannot open the file itself.
  usePageSublink(
    data
      ? {
          parent: "/safety-files",
          to: `/safety-files/${slug}/mitigations/${mitigationId}/member`,
          label: `${data.mitigation.id}, ${data.safety_file.name}`,
        }
      : null,
  );

  if (error) {
    return (
      <Stack>
        <PageHeader title="Mitigation" />
        <Box role="alert">
          <StateMessage
            icon={<IconAlertCircle />}
            colour="alert"
            title="Could not open that mitigation"
            description={error}
          />
        </Box>
      </Stack>
    );
  }
  if (!data) return <PageSpinner label="Loading the mitigation" />;

  const { mitigation, safety_file: file } = data;

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={`${mitigation.id}: ${mitigation.title}`} />
        <BodyText>
          From the safety file {file.name}. You were given this mitigation to work on, so you
          can read it, but nothing else in the safety file.
        </BodyText>
        {data.ask.trim() && (
          <Stack gap="xs">
            <Heading>What you have been asked to do</Heading>
            <BodyText preserveLines>{data.ask}</BodyText>
          </Stack>
        )}
        <MitigationDetail
          narrative={NO_NARRATIVE}
          slug={slug}
          mitigation={mitigation}
          hazards={[]}
          hazardsWithheld
          reference={data.head_sha}
          showTitle={false}
        />
        <BodyText>This is recorded evidence, not approval to deploy.</BodyText>
      </Stack>
    </Box>
  );
}
