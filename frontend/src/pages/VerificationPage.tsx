import { Group, Stack } from "@mantine/core";
import { useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";

import { api } from "../api/client";
import { useSession } from "../auth/useSession";
import { SecondaryButton } from "../components/button";
import { Form, SubmitButton } from "../components/form/Form";
import type { FormSubmitResult } from "../components/form/Form";
import { BodyText, PageHeader, TextLink } from "../components/typography";
import { WelcomeLayout } from "../components/layouts";
import { apiFailure } from "../lib/forms";
import { WAITING_INVITATIONS_PATH, saysInvitationsWaiting } from "../lib/invitations";
import MiniStateMessage from "../components/mini-state-message";

/** These forms send no fields, only the request itself. */
type NoValues = Record<string, never>;

export function VerificationNoticePage() {
  const { user, refresh, signOut, signingOut } = useSession();
  const location = useLocation();
  // The server's word on the last resend that worked, and whether anybody
  // has pressed resend yet. Once they have, the lines about registration's
  // own email give way, so the page never shows two outcomes at once.
  const [resent, setResent] = useState<string | null>(null);
  const [resendTried, setResendTried] = useState(false);

  if (user?.is_verified) return <Navigate to="/safety-files" replace />;

  async function resend(): Promise<FormSubmitResult<NoValues>> {
    setResendTried(true);
    setResent(null);

    try {
      const response = await api.post<{ detail: string }>("/auth/verify/resend/");
      setResent(response.detail);

      return {
        state: "success",
        message: { title: "Email sent", description: response.detail },
      };
    } catch (error) {
      return apiFailure<NoValues>(error, "Could not send confirmation", []);
    }
  }

  return (
    <WelcomeLayout>
      <Stack>
        <PageHeader
          title="Confirm your email address"
          subtitle={
            user
              ? `You are signed in as ${user.email}. Your email address is not confirmed yet.`
              : undefined
          }
        />

        <Form<NoValues>
          defaultValues={{}}
          onSubmit={resend}
          submitLabel="Resend confirmation email"
          submittingLabel="Sending…"
          blockNavigation={false}
        >
          <Stack>
            <MiniStateMessage />
            {resent !== null && (
              <MiniStateMessage variant="success" title="Email sent" description={resent} />
            )}
            {!resendTried && location.state?.emailSent === false && (
              <MiniStateMessage
                variant="warning"
                title="Account created, but email delivery failed"
                description="Your account exists. Please wait ten minutes, then request another confirmation email. Contact an administrator if delivery keeps failing."
              />
            )}
            {!resendTried && location.state?.emailSent === true && (
              <MiniStateMessage
                variant="success"
                title="A confirmation email was sent"
                description="Follow the link in it to confirm your email address."
              />
            )}
            <BodyText>
              Check your inbox and follow the confirmation link before opening or creating
              safety files. You can still edit your profile.
            </BodyText>
            <SubmitButton />
          </Stack>
        </Form>

        <Group justify="flex-end">
          <SecondaryButton onClick={() => void refresh()}>
            I have confirmed my email - check again
          </SecondaryButton>
        </Group>

        {/* This page's own way out, such as after registering with the wrong
            address: a welcome page has no side bar. */}
        <Group justify="flex-end">
          <SecondaryButton
            onClick={() => void signOut()}
            disabled={signingOut}
            busy={signingOut}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </SecondaryButton>
        </Group>

        <TextLink to="/settings/profile" standalone>
          Edit your profile
        </TextLink>
      </Stack>
    </WelcomeLayout>
  );
}

export function VerificationConfirmPage() {
  const { userId, token } = useParams();
  const { user, refresh } = useSession();
  const navigate = useNavigate();
  const [confirmed, setConfirmed] = useState(false);
  // Whether an invitation is waiting for the address just confirmed. The
  // server says so only for a first confirmation, the moment a new joiner
  // arrives, so later visits to the link land as they always have.
  const [invited, setInvited] = useState(false);

  async function confirm(): Promise<FormSubmitResult<NoValues>> {
    try {
      const reply = await api.post<unknown>("/auth/verify/", { user_id: userId, token });
      await refresh();
      const waiting = saysInvitationsWaiting(reply);

      // Straight to the invitations, but only for the account just
      // confirmed: confirming a link never changes who is signed in, so
      // someone else signed in here stays where they are.
      if (waiting && user?.id === userId) {
        void navigate(WAITING_INVITATIONS_PATH, { replace: true });
      }

      setInvited(waiting);
      setConfirmed(true);

      return { state: "success", message: { title: "Email address confirmed" } };
    } catch (error) {
      return apiFailure<NoValues>(error, "Could not confirm this address", []);
    }
  }

  return (
    <WelcomeLayout>
      <Stack>
        <PageHeader
          title={
            confirmed ? "Email address confirmed" : "Confirm the email address in this link"
          }
        />

        {confirmed ? (
          <Stack>
            {/* Announced, as the green line it replaces was: the confirm
                button has gone, and the title alone is not read out. */}
            <div role="status">
              <BodyText>Your account can now open and create safety files.</BodyText>
            </div>
            {user ? (
              <TextLink to="/safety-files" standalone>
                Open your safety files
              </TextLink>
            ) : (
              // Signed out, as on another device: signing in goes to the
              // invitations when one is waiting, through the same saved page
              // a sign-in returns to.
              <TextLink
                to="/login"
                state={
                  invited
                    ? { from: { pathname: WAITING_INVITATIONS_PATH, search: "", hash: "" } }
                    : undefined
                }
                standalone
              >
                Sign in
              </TextLink>
            )}
          </Stack>
        ) : (
          <Form<NoValues>
            defaultValues={{}}
            onSubmit={confirm}
            submitLabel="Confirm email address"
            submittingLabel="Confirming…"
            blockNavigation={false}
          >
            <Stack>
              <MiniStateMessage />
              <BodyText>
                This confirms the address for the account named in your email. It does not sign
                you in or change which account is signed in.
              </BodyText>
              <SubmitButton />
              <TextLink to="/verify-email" standalone>
                Expired link? Sign in to request another
              </TextLink>
            </Stack>
          </Form>
        )}
      </Stack>
    </WelcomeLayout>
  );
}
