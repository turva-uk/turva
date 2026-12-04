/**
 * SignOffApprovalView
 *
 * A view made up for the journey's user story 13, "CSO signs off the DCB0160":
 * the sign-off panel, "Approval by the Clinical Safety Officer", saying
 * exactly which version of the file is being approved. The version is in
 * full, in the body font: at sign-off the exact version is the evidence.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it does nothing when pressed. Turva's `SignOffPanel` is a
 * retained proposal that says so on screen, so the story draws its own
 * panel from the same shared pieces.
 */

import { Box, Group, List, Stack } from "@mantine/core";
import type { ReactNode } from "react";
import BaseCard from "@/components/base-card/BaseCard";
import IconTextButton from "@/components/button/IconTextButton";
import { BodyText, Heading, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import { APPROVED_VERSION, SAMPLE_DOCUMENTS, SAMPLE_FILE, SIGNER } from "./signOffSample";

type Props = {
  /** Called when the approve button is pressed; nothing by default */
  onApprove?: () => void;
  /**
   * Whether to highlight the version and the approve button for the story
   * step. Off by default, as when the page sits behind the confirmation.
   */
  highlighted?: boolean;
};

/**
 * *element* with a highlight round it, when *highlighted*. A full-width
 * highlight sits lower, to leave room for its label above it.
 */
function maybeHighlight(
  highlighted: boolean,
  label: string,
  element: ReactNode,
  inline = false,
): ReactNode {
  if (!highlighted) {
    return element;
  }

  const highlight = (
    <HighlightAround label={label} inline={inline}>
      {element}
    </HighlightAround>
  );

  return inline ? highlight : <Box mt="xl">{highlight}</Box>;
}

function doNothing(): void {}

export default function SignOffApprovalView({
  onApprove = doNothing,
  highlighted = false,
}: Props) {
  return (
    <Stack gap="lg">
      <PageHeader title="Sign-off" subtitle={SAMPLE_FILE.name} />

      <BaseCard data-testid="approval-panel">
        <Stack gap="sm">
          <Heading>Approval by the Clinical Safety Officer</Heading>
          <BodyText>Post holder: {SIGNER.name}</BodyText>

          <BodyText>You would be approving the file exactly as it stands at version:</BodyText>
          {maybeHighlight(
            highlighted,
            "1. Check the version",
            <BodyText>{APPROVED_VERSION}</BodyText>,
          )}

          <BodyText>At that version the file holds:</BodyText>
          <List>
            {SAMPLE_DOCUMENTS.map((document) => (
              <List.Item key={document.path}>
                <BodyText>{document.title}</BodyText>
              </List.Item>
            ))}
            <List.Item>
              <BodyText>6 hazards and 7 mitigations</BodyText>
            </List.Item>
          </List>

          <Group justify="flex-end">
            {maybeHighlight(
              highlighted,
              "2. Press to approve",
              <IconTextButton
                icon="check"
                label="Approve the safety case"
                onClick={onApprove}
              />,
              true,
            )}
          </Group>
        </Stack>
      </BaseCard>
    </Stack>
  );
}
