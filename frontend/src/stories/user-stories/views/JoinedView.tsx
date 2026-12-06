/**
 * JoinedView
 *
 * A view made up for the journey's user story 7, "The invited person
 * joins": membership accepted, with what to do next as cards. Opening the
 * organisation is one; declaring that they act as a Clinical Safety
 * Officer (CSO) is the other, since the organisation can appoint only
 * somebody who has.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it does nothing when pressed. The real page offers only
 * the organisation.
 */

import { Box, Stack } from "@mantine/core";
import ActionCard from "@/components/action-card";
import { IconBuildingCommunity, IconCertificate } from "@/components/icons/appIcons";
import { StatusLine } from "@/components/message-cards";
import { PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import AppFrame from "./AppFrame";
import { SAMPLE_INVITATION } from "./invitationSample";

function doNothing(): void {}

export default function JoinedView() {
  return (
    <AppFrame signedInAs="the colleague">
      <Stack maw="50rem">
        <PageHeader title="Join an organisation" />

        <StatusLine
          variant="success"
          title="Membership accepted"
          description={`You are now a member of ${SAMPLE_INVITATION.organisation}. Membership on its own gives no access to safety evidence.`}
        />

        <Box mt="lg">
          <HighlightAround label="Press this">
            <ActionCard
              icon={<IconCertificate />}
              iconSize="md"
              title="Declare that you act as a CSO"
              subtitle="Add your professional registration to your profile, so the organisation can appoint you as one of its Clinical Safety Officers."
              buttonLabel="Go to your profile"
              onClick={doNothing}
              fullWidth
            />
          </HighlightAround>
        </Box>

        <ActionCard
          icon={<IconBuildingCommunity />}
          iconSize="md"
          title={SAMPLE_INVITATION.organisation}
          subtitle="See its members, their appointments and the safety files it has adopted."
          buttonLabel="Open your organisation"
          buttonVariant="light"
          onClick={doNothing}
          fullWidth
        />
      </Stack>
    </AppFrame>
  );
}
