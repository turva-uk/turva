/**
 * SignOffFileView
 *
 * A view made up for the journey's user story 13, "CSO signs off the DCB0160":
 * the safety file's page as it might look with sign-off, showing where
 * the file stands, its documents, and the next step in its process. After
 * a change it also lists the earlier approval against the version it was
 * given at.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it does nothing when pressed. Turva has no sign-off yet,
 * and how a change after sign-off is treated is for a Clinical Safety
 * Officer to decide.
 *
 * Its `highlight` names the one thing a story step points at, so each step
 * that shows the page highlights only its own action.
 */

import { Box, Stack } from "@mantine/core";
import BaseCard from "@/components/base-card/BaseCard";
import IconTextButton from "@/components/button/IconTextButton";
import DocumentTable from "@/components/safety/DocumentTable";
import NextStepCard from "@/components/safety/NextStepCard";
import SafetyStatusBadge from "@/components/safety/SafetyStatusBadge";
import { BodyText, Heading, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import {
  APPROVED_VERSION,
  CHANGED_PROCESS,
  LATER_CHANGE,
  READY_PROCESS,
  SAMPLE_DOCUMENTS,
  SAMPLE_FILE,
  SIGNED_ON,
  SIGNER,
} from "./signOffSample";
import classes from "./SignOffFileView.module.css";

/** What a story step points at: the sign-off button, or the earlier approval. */
export type SignOffFileHighlight = "open-sign-off" | "earlier-approval";

type Props = {
  /** Whether a team member has changed the file since it was approved */
  changedSinceApproval?: boolean;
  /** What to highlight for the story step; nothing by default */
  highlight?: SignOffFileHighlight;
};

function doNothing(): void {}

export default function SignOffFileView({ changedSinceApproval = false, highlight }: Props) {
  const process = changedSinceApproval ? CHANGED_PROCESS : READY_PROCESS;
  const openSignOff = <IconTextButton icon="check" label="Open sign-off" onClick={doNothing} />;
  const status = <SafetyStatusBadge status="draft" />;

  return (
    <Stack gap="lg">
      <PageHeader
        title={SAMPLE_FILE.name}
        subtitle={SAMPLE_FILE.subtitle}
        action={
          highlight === "earlier-approval" ? (
            <HighlightAround label="1. A draft again" inline>
              {status}
            </HighlightAround>
          ) : (
            status
          )
        }
        actionAlign="center"
      />

      <Box className={highlight === "open-sign-off" ? classes.roomAbove : undefined}>
        <NextStepCard
          process={process}
          onOpenGuide={doNothing}
          action={
            highlight === "open-sign-off" ? (
              <HighlightAround label="Press this" inline>
                {openSignOff}
              </HighlightAround>
            ) : (
              openSignOff
            )
          }
        />
      </Box>

      {changedSinceApproval && (
        <EarlierApproval highlighted={highlight === "earlier-approval"} />
      )}

      <Stack gap="sm">
        <Heading>Documents</Heading>
        <DocumentTable documents={SAMPLE_DOCUMENTS} />
      </Stack>
    </Stack>
  );
}

/** The approval given before the later change, against its version. */
function EarlierApproval({ highlighted }: { highlighted: boolean }) {
  const card = (
    <BaseCard data-testid="earlier-approval">
      <Stack gap="sm">
        <Heading>Earlier approval</Heading>
        <BodyText>
          Approved for go-live by {SIGNER.name} on {SIGNED_ON}, at version:
        </BodyText>
        <BodyText>{APPROVED_VERSION}</BodyText>
        <BodyText>
          {`Since then, ${LATER_CHANGE.author_name} has saved "${LATER_CHANGE.subject}" on 7 December 2026, so the file is a draft again. The approval stays in its history, against the version it was given at.`}
        </BodyText>
      </Stack>
    </BaseCard>
  );

  if (!highlighted) {
    return card;
  }

  return <HighlightAround label="2. Read the earlier approval">{card}</HighlightAround>;
}
