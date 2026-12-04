/**
 * AcceptInvitationView
 *
 * A view made up for the journey's user story 7, "The invited person
 * joins": the invitation again, straight after the account is made, with
 * the person signed in and one thing left to do, accept it. It looks as the
 * real signed-in invitation page does; what is new is arriving here without
 * going back to the email. The button is drawn as the real form's submit
 * button draws it.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it does nothing when pressed.
 */

import { Button, Group, Stack } from "@mantine/core";
import { BaseCard } from "@/components/base-card";
import { BodyText, BodyTextBold, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import AppFrame from "./AppFrame";
import { INVITATION_SENTENCE, MEMBERSHIP_ONLY, SAMPLE_INVITATION } from "./invitationSample";

function doNothing(): void {}

export default function AcceptInvitationView() {
  return (
    <AppFrame signedInAs="the colleague">
      <Stack maw="50rem">
        <PageHeader title="Join an organisation" />

        <BaseCard>
          <Stack gap="xs">
            <BodyTextBold>{SAMPLE_INVITATION.organisation}</BodyTextBold>
            <BodyText>{INVITATION_SENTENCE}</BodyText>
          </Stack>
        </BaseCard>

        <BodyText>{MEMBERSHIP_ONLY}</BodyText>
        <BodyText>{`You are signed in as ${SAMPLE_INVITATION.email}.`}</BodyText>

        <Group justify="flex-end">
          <HighlightAround label="Press this" inline>
            <Button size="md" onClick={doNothing}>
              Accept invitation
            </Button>
          </HighlightAround>
        </Group>
      </Stack>
    </AppFrame>
  );
}
