import { Box, Stack } from "@mantine/core";
import { useEffect } from "react";
import { useParams } from "react-router";

import { api, ApiError } from "../api/client";

import type { DocumentReading, MemberMitigation } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import type { FormSubmitResult } from "../components/form/Form";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { PageStateMessage } from "../components/page-message";
import { usePageSublink } from "../components/navigation";
import { useReplaceableMessage } from "../components/page-message";
import EvidenceSubmissionForm, {
  type EvidenceSubmissionInput,
  type EvidenceValues,
} from "../components/safety/EvidenceSubmissionForm";
import EvidenceSubmissionsTable from "../components/safety/EvidenceSubmissionsTable";
import MitigationDetail from "../components/safety/MitigationDetail";
import { BodyText, Heading, PageHeader } from "../components/typography";
import { apiFailure } from "../lib/forms";
import { inboxChanged } from "../lib/inbox";
import { isConflict, isNotFound, submitEvidence } from "../lib/safety";

/**
 * A member's read carries no narrative: they are given the mitigation's
 * details alone, so the page draws no narrative section.
 */
const NO_NARRATIVE: DocumentReading = { available: true, blocks: [], unsupported: 0 };

const NOT_FOUND =
  "That mitigation was not given to you, or it has been taken back. Ask the CSO who gave it to you.";

const NOT_SENT = "Evidence not sent";

/**
 * A member's read of one mitigation they were given (ADR 0015): that
 * mitigation and nothing else of the safety file, with what the CSO asked
 * them to do, left out when the ask is empty, a form to send evidence on
 * it and every submission on it so far (ADR 0018). The server decides; a
 * mitigation taken back answers as not found.
 */
export function MemberMitigationPage() {
  const { slug = "", mitigationId = "" } = useParams();
  const showOutcome = useReplaceableMessage();
  // Directly below the title, where the evidence form's messages show.
  const { data, error, reload } = useApiResource<MemberMitigation>(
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
        <PageStateMessage
          role="alert"
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not open that mitigation"
          description={error}
        />
      </Stack>
    );
  }
  if (!data) return <PageSpinner label="Loading the mitigation" />;

  const { mitigation, safety_file: file } = data;
  const here = `/safety-files/${slug}/mitigations/${mitigationId}/member`;
  const opened = data.head_sha;

  /**
   * Sends the evidence with the version the page opened. A success reads
   * the page again, which starts a blank form, and says so under the
   * title. A failure keeps the draft in the form and says why.
   */
  async function send(
    input: EvidenceSubmissionInput,
  ): Promise<FormSubmitResult<EvidenceValues>> {
    showOutcome(null);

    try {
      await submitEvidence(slug, mitigation.id, { ...input, expected_head: opened });
    } catch (failed: unknown) {
      if (isConflict(failed)) {
        return {
          state: "error",
          message: {
            title: NOT_SENT,
            description: `${mitigation.id} changed after you opened it, so nothing was sent. Open the latest version to see what changed, then send your evidence again.`,
            action: { label: "Open latest version", href: here },
          },
        };
      }
      if (isNotFound(failed)) {
        return {
          state: "error",
          message: {
            title: NOT_SENT,
            description: `You no longer have access to ${mitigation.id}, so nothing was sent. Ask the CSO who delegated it to you.`,
          },
        };
      }
      if (failed instanceof ApiError) {
        return apiFailure<EvidenceValues>(failed, NOT_SENT, ["statement"]);
      }
      throw failed;
    }

    const message = {
      title: "Evidence sent",
      description: "A CSO on the safety file's team will verify it or return it to you.",
    };
    showOutcome({ variant: "success", ...message });
    reload();
    // Sending again takes a returned submission off the inbox.
    inboxChanged();

    return { state: "success", message };
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={`${mitigation.id}: ${mitigation.title}`} />
        <BodyText>From the safety file {file.name}.</BodyText>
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
          // The text may be anybody's, and becomes the member's own once a
          // CSO verifies what they send.
          evidenceHeading="Evidence on record"
          evidenceNote={`What the safety file holds for ${mitigation.id} now. Evidence you send replaces it once a CSO verifies it.`}
        />
        <Stack gap="md">
          <Heading>Your evidence</Heading>
          <EvidenceSubmissionForm
            // A new version is a new, blank form once a send succeeds.
            key={data.head_sha}
            onSubmit={send}
          />
        </Stack>
        <Stack gap="md">
          <Heading>Evidence submissions</Heading>
          <EvidenceSubmissionsTable
            mitigationId={mitigation.id}
            submissions={data.submissions}
          />
        </Stack>
      </Stack>
    </Box>
  );
}
