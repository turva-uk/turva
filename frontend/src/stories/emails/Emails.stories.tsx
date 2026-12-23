/**
 * Foundations/Emails
 *
 * Turva's styled emails, as the backend renders them. The renders are
 * committed in `rendered/` by `just email-preview` and checked against the
 * templates by a backend test, so what is shown here is what the renderer
 * makes. Each story shows the inbox line (sender, subject and preheader)
 * above the email.
 *
 * The organisation invitation, email confirmation and password reset are
 * sent as shown here.
 */

import { Stack } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryNote } from "@/stories/variants";
import EmailFrame, { type EmailDevice } from "./EmailFrame";
import InboxLine from "./InboxLine";
import { emailIds, emailLabels, renderedEmail, type EmailScheme } from "./renderedEmails";

interface EmailPreviewProps {
  /** Which email, by its preview id */
  email: string;
  device: EmailDevice;
  scheme: EmailScheme;
}

function EmailPreview({ email, device, scheme }: EmailPreviewProps) {
  const rendered = renderedEmail(email, scheme);

  return (
    <Stack gap="sm">
      <div>
        <InboxLine name="From:" value={rendered.fromName} />
        <InboxLine name="Subject:" value={rendered.subject} />
        <StoryNote mt={0}>{rendered.preheader}</StoryNote>
      </div>
      <EmailFrame
        // Remounts on every change, so the height is measured afresh
        key={`${email}-${device}-${scheme}`}
        email={rendered}
        device={device}
      />
    </Stack>
  );
}

const meta: Meta<typeof EmailPreview> = {
  title: "Foundations/Emails",
  component: EmailPreview,
  parameters: {
    layout: "padded",
  },
  argTypes: {
    email: {
      control: { type: "select", labels: emailLabels },
      options: emailIds,
    },
    device: {
      control: "inline-radio",
      options: ["desktop", "phone"],
    },
    scheme: {
      control: "inline-radio",
      options: ["light", "dark", "client"],
      description:
        "What a mail client that honours dark mode shows. Gmail and Outlook apply " +
        "their own inversion instead. Client follows the viewer's own setting.",
    },
  },
  args: {
    device: "desktop",
    scheme: "light",
  },
};

export default meta;

type Story = StoryObj<typeof EmailPreview>;

/** An administrator invites somebody to join their organisation. */
export const OrganisationInvitation: Story = {
  args: { email: "organisation-invitation" },
};

/** The operator invites the first administrator of an organisation they added. */
export const AdministratorInvitation: Story = {
  args: { email: "administrator-invitation" },
};

export const OnAPhone: Story = {
  args: { email: "organisation-invitation", device: "phone" },
};

/** Somebody has registered, and confirms the address they used. */
export const EmailConfirmation: Story = {
  args: { email: "email-confirmation" },
};

/** Somebody asked to reset their password. */
export const PasswordReset: Story = {
  args: { email: "password-reset" },
};

/** What a mail client in dark mode shows. */
export const DarkMode: Story = {
  args: { email: "organisation-invitation", scheme: "dark" },
};
