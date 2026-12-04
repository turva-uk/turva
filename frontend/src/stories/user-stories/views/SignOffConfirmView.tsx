/**
 * SignOffConfirmView
 *
 * A view made up for the journey's user story 13, "CSO signs off the DCB0160":
 * the confirmation that asks the CSO for their authenticator code before
 * the approval, drawn over the sign-off page.
 *
 * It looks like `CodeConfirmModal`, but is drawn in place. A Mantine modal
 * covers the whole browser window, which in a story step would hide the
 * step's heading, so this dialog sits inside the step's frame, and the
 * page behind it is inert.
 *
 * The buttons are the real ButtonPair, with the story's highlight laid over
 * the approve button alone by HighlightedButtonPair.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it approves nothing.
 */

import { Box, Overlay, Stack } from "@mantine/core";
import { useId } from "react";
import BaseCard from "@/components/base-card/BaseCard";
import { TextField } from "@/components/form";
import { BodyText, Heading } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import HighlightedButtonPair from "../HighlightedButtonPair";
import { APPROVED_VERSION, SAMPLE_FILE } from "./signOffSample";
import SignOffApprovalView from "./SignOffApprovalView";
import classes from "./SignOffConfirmView.module.css";

/** The code the CSO has typed, as the story shows it. */
const SAMPLE_CODE = "482913";

export default function SignOffConfirmView() {
  const titleId = useId();

  return (
    <div className={classes.stage}>
      <div inert>
        <SignOffApprovalView />
      </div>
      <Overlay backgroundOpacity={0.35} zIndex={1} />

      <BaseCard
        className={classes.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <Stack gap="md">
          <div id={titleId}>
            <Heading justify="centre">Approve the safety case</Heading>
          </div>
          <BodyText justify="centre">
            You are approving {SAMPLE_FILE.shortName} at version {APPROVED_VERSION} for go-live.
          </BodyText>
          {/* Room above each highlight for its label. */}
          <Box mt="lg">
            <HighlightAround label="1. Enter the code">
              <TextField
                label="Authenticator code"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                defaultValue={SAMPLE_CODE}
              />
            </HighlightAround>
          </Box>

          {/* The real ButtonPair, with the main button highlighted. Both do nothing. */}
          <HighlightedButtonPair
            acceptLabel="Approve"
            label="2. Press to approve"
            justify="center"
          />
        </Stack>
      </BaseCard>
    </div>
  );
}
