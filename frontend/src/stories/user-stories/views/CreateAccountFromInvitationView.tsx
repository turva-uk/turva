/**
 * CreateAccountFromInvitationView
 *
 * A view made up for the journey's user story 7, "The invited person
 * joins": creating an account from an invitation. The email address is the
 * invited one, filled in and fixed. Opening the invitation's link from
 * that inbox already shows the person can read its email, so no second
 * email asks them to confirm it, and the account comes straight back to
 * the invitation.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it saves nothing. Whether an invitation's link may confirm
 * an address is a decision still to make, recorded in the user stories
 * plan.
 */

import { Button, Group, Stack } from "@mantine/core";
import { EmailField, PasswordField, TextField } from "@/components/form";
import { BodyText, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import { SAMPLE_INVITATION } from "./invitationSample";
import WelcomeFrame from "./WelcomeFrame";

function doNothing(): void {}

export default function CreateAccountFromInvitationView() {
  return (
    <WelcomeFrame>
      <Stack>
        <PageHeader title="Create your account" />
        <BodyText>
          {`For your invitation to join ${SAMPLE_INVITATION.organisation}. When your account is made, you come straight back to the invitation.`}
        </BodyText>

        <EmailField
          label="Email address"
          description="The address your invitation was sent to. Opening its link has already confirmed it."
          defaultValue={SAMPLE_INVITATION.email}
          readOnly
        />
        <TextField label="First name" defaultValue={SAMPLE_INVITATION.firstName} />
        <TextField label="Last name" defaultValue={SAMPLE_INVITATION.lastName} />
        <PasswordField label="Password" defaultValue="sample-password" />
        <PasswordField label="Confirm password" defaultValue="sample-password" />

        {/* Drawn as the real form's submit button draws it, 48px below the last field. */}
        <Group justify="flex-end" mt="xl">
          <HighlightAround label="Press this" inline>
            <Button size="md" onClick={doNothing}>
              Create account
            </Button>
          </HighlightAround>
        </Group>
      </Stack>
    </WelcomeFrame>
  );
}
