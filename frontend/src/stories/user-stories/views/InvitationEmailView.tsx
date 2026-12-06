/**
 * InvitationEmailView
 *
 * A view made up for the journey's user story 7, "The invited person
 * joins": the invitation email as it arrives in the colleague's inbox, with
 * who sent it, what it offers and one button to open it.
 *
 * The email itself is the styled invitation the backend renders
 * (`app/emails/`), from the render committed for the Foundations/Emails
 * story, in the colour scheme Storybook is showing. The red highlight sits
 * over its button, measured from the render.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it does nothing when pressed. The real invitation is plain
 * text today; this shows the styled one we could send.
 */

import { Stack, useComputedColorScheme } from "@mantine/core";
import EmailFrame from "../../emails/EmailFrame";
import InboxLine from "../../emails/InboxLine";
import { renderedEmail } from "../../emails/renderedEmails";
import { SAMPLE_INVITATION } from "./invitationSample";

export default function InvitationEmailView() {
  const scheme = useComputedColorScheme("light");
  const email = renderedEmail("organisation-invitation", scheme);

  return (
    <Stack gap="md">
      <Stack gap={4}>
        <InboxLine name="From:" value={email.fromName} />
        <InboxLine name="To:" value={SAMPLE_INVITATION.email} />
        <InboxLine name="Subject:" value={email.subject} />
      </Stack>

      <EmailFrame
        // Remounts when the scheme changes, so the frame is measured afresh
        key={scheme}
        email={email}
        highlight={{ link: "Open your invitation", label: "Press this" }}
      />
    </Stack>
  );
}
