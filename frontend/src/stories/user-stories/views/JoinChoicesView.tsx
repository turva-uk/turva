/**
 * JoinChoicesView
 *
 * A view made up for the journey's user story 7, "The invited person
 * joins": the invitation page for somebody not signed in, with the two
 * ways on as cards, creating an account first because most people invited
 * are new to Turva. Each names the invited address, and each brings the
 * person back to this invitation when they are done.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it does nothing when pressed. The real page has two small
 * links, and asks the person to reopen the invitation from their email.
 */

import { Box, Stack } from "@mantine/core";
import ActionCard from "@/components/action-card";
import { BaseCard } from "@/components/base-card";
import { IconLogin, IconUserPlus } from "@/components/icons/appIcons";
import { BodyText, BodyTextBold, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import { INVITATION_SENTENCE, MEMBERSHIP_ONLY, SAMPLE_INVITATION } from "./invitationSample";
import WelcomeFrame from "./WelcomeFrame";

function doNothing(): void {}

export default function JoinChoicesView() {
  return (
    <WelcomeFrame>
      <Stack>
        <PageHeader title="Join an organisation" />

        <BaseCard>
          <Stack gap="xs">
            <BodyTextBold>{SAMPLE_INVITATION.organisation}</BodyTextBold>
            <BodyText>{INVITATION_SENTENCE}</BodyText>
          </Stack>
        </BaseCard>

        <BodyText>{MEMBERSHIP_ONLY}</BodyText>

        <Box mt="lg">
          <HighlightAround label="Press this">
            <ActionCard
              icon={<IconUserPlus />}
              iconSize="md"
              title="New to Turva?"
              subtitle={`Create your account as ${SAMPLE_INVITATION.email}. You come straight back here.`}
              buttonLabel="Create an account"
              onClick={doNothing}
              fullWidth
            />
          </HighlightAround>
        </Box>

        <ActionCard
          icon={<IconLogin />}
          iconSize="md"
          title="Already have an account?"
          subtitle={`Sign in as ${SAMPLE_INVITATION.email}. You come straight back here.`}
          buttonLabel="Sign in"
          buttonVariant="light"
          onClick={doNothing}
          fullWidth
        />
      </Stack>
    </WelcomeFrame>
  );
}
