import { Box, Stack } from "@mantine/core";
import { useEffect, useState } from "react";
import { useLocation, useParams } from "react-router";

import { ApiError, api } from "../api/client";
import type { InvitationPreview } from "../api/types";
import { useSession } from "../auth/useSession";
import { Form, FormStatus, SubmitButton } from "../components/form/Form";
import { BaseCard } from "../components/base-card";
import ActionCard from "../components/action-card";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconBuildingCommunity,
} from "../components/icons/appIcons";
import { WelcomeLayout } from "../components/layouts";
import { PageSpinner } from "../components/loading-spinner";
import { PageStateMessage } from "../components/page-message";
import type { FormSubmitResult } from "../components/form/Form";
import { BodyText, BodyTextBold, PageHeader, TextLink } from "../components/typography";
import { apiFailure } from "../lib/forms";
import { MEMBERSHIP_ONLY, formatExpiry } from "../lib/invitations";
import MiniStateMessage from "../components/mini-state-message";

/** Accepting sends no fields, only the token from the link. */
type NoValues = Record<string, never>;

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; preview: InvitationPreview }
  | { status: "failed"; message: string };

const ADMINISTRATION_ONLY =
  "Being its administrator lets you invite members and appoint CSOs. It is not a CSO appointment and gives no access to safety evidence.";

/** What accepting grants, in the words for this kind of invitation. */
function grantNote(preview: InvitationPreview): string {
  return preview.as_administrator ? ADMINISTRATION_ONLY : MEMBERSHIP_ONLY;
}

/** What the person is invited to do, as "to join X" or "to be the administrator of X". */
function invitedTo(preview: InvitationPreview): string {
  return preview.as_administrator
    ? `to be the administrator of ${preview.organisation_name}`
    : `to join ${preview.organisation_name}`;
}

function AccountScope() {
  return (
    <BodyText>
      Your account belongs to this Turva installation, not to every Turva service. Organisations
      have their own memberships within an installation. An account on another NHS
      organisation's Turva service does not sign you in here.
    </BodyText>
  );
}

/**
 * Ask the server what the invitation is for, so nobody accepts one blind.
 * A POST, so the token from the link's fragment stays in the request body
 * and out of every URL.
 */
function useInvitationPreview(invitationId: string | undefined, token: string): PreviewState {
  const key = `${invitationId ?? ""}#${token}`;
  const [result, setResult] = useState<{ key: string; state: PreviewState } | null>(null);

  useEffect(() => {
    if (!invitationId || !token) return;
    let cancelled = false;

    api
      .post<InvitationPreview>(`/invitations/${invitationId}/preview/`, { token })
      .then((preview) => {
        if (!cancelled) setResult({ key, state: { status: "ready", preview } });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        const message =
          cause instanceof ApiError ? cause.message : "Something went wrong. Please try again.";
        setResult({ key, state: { status: "failed", message } });
      });

    return () => {
      cancelled = true;
    };
  }, [invitationId, token, key]);

  return result?.key === key ? result.state : { status: "loading" };
}

/**
 * Who sent the invitation, and for which organisation. A plain card, not a
 * coloured message: it is the page's subject, not an alert. It says "you"
 * rather than the address, which the page gives just below it.
 */
function InvitationDetails({ preview }: { preview: InvitationPreview }) {
  const sentence = `${preview.inviter_name} has invited you ${invitedTo(preview)}. The invitation expires on ${formatExpiry(preview.expires_at)}.`;

  return (
    <BaseCard>
      <Stack gap="xs">
        <BodyTextBold>{preview.organisation_name}</BodyTextBold>
        <BodyText>{sentence}</BodyText>
      </Stack>
    </BaseCard>
  );
}

function MissingToken({ welcome }: { welcome: boolean }) {
  return (
    <LinkError
      welcome={welcome}
      title="The invitation token is missing"
      description="Reopen the complete link from the email."
    />
  );
}

function Unusable({ message, welcome }: { message: string; welcome: boolean }) {
  return (
    <LinkError
      welcome={welcome}
      title="This invitation cannot be used"
      description={`${message} Ask whoever invited you to send a new invitation.`}
    />
  );
}

interface LinkErrorProps {
  /** Signed out, in `WelcomeLayout`'s narrow form column */
  welcome: boolean;
  title: string;
  description: string;
}

// Signed out, the page is a welcome page, so the error is a
// `MiniStateMessage`: a card would be the loudest thing in the narrow
// column. Signed in, the page is full width and keeps its card, under the
// page's title, as every other page does.
function LinkError({ welcome, title, description }: LinkErrorProps) {
  if (welcome) {
    return <MiniStateMessage variant="error" title={title} description={description} />;
  }

  return (
    <PageStateMessage
      role="alert"
      icon={<IconAlertCircle />}
      colour="alert"
      title={title}
      description={description}
    />
  );
}

export function InvitationPage() {
  const { invitationId } = useParams();
  const location = useLocation();
  const { user } = useSession();
  const [accepted, setAccepted] = useState<string | null>(null);
  // The token stays in the URL fragment, not query strings or request paths.
  const token = location.hash.slice(1);
  const preview = useInvitationPreview(invitationId, token);

  async function accept(): Promise<FormSubmitResult<NoValues>> {
    try {
      const result = await api.post<{ organisation_id: string }>(
        `/invitations/${invitationId}/accept/`,
        { token },
      );
      setAccepted(result.organisation_id);

      return { state: "success", message: { title: "Membership accepted" } };
    } catch (error) {
      return apiFailure<NoValues>(error, "Could not accept invitation", []);
    }
  }

  // The organisation is named before anything else, so the page never asks
  // anyone to sign in for, or accept, an invitation it has not described.
  const welcome = !user;
  const about = !token ? (
    <MissingToken welcome={welcome} />
  ) : preview.status === "loading" ? (
    <PageSpinner label="Checking the invitation" />
  ) : preview.status === "failed" ? (
    <Unusable message={preview.message} welcome={welcome} />
  ) : (
    <InvitationDetails preview={preview.preview} />
  );

  if (!user) {
    return (
      <WelcomeLayout>
        <Stack>
          <PageHeader title="Join an organisation" />
          {about}
          {preview.status === "ready" && (
            <Stack>
              <AccountScope />
              <BodyText>
                First, sign in here as {preview.preview.email}. If you do not have an account on
                this installation, create one with that address and confirm your email.
              </BodyText>
              <BodyText>
                {preview.preview.as_administrator ? (
                  // An administrator invitation is accepted only through its
                  // link, so confirming an email does not show it.
                  <>
                    Then reopen this invitation link from your email to review and accept being
                    the administrator of {preview.preview.organisation_name}. Signing in or
                    creating an account does not accept the invitation.
                  </>
                ) : (
                  <>
                    If you are new to Turva, once you confirm your email, Turva shows you this
                    invitation. If you already have an account, sign in, then open this link
                    again. Signing in or creating an account does not accept the invitation.
                  </>
                )}
              </BodyText>
              <TextLink to="/login" standalone>
                Sign in to this Turva
              </TextLink>
              <TextLink to="/register" standalone>
                Create an account on this Turva
              </TextLink>
            </Stack>
          )}
        </Stack>
      </WelcomeLayout>
    );
  }

  const invitedElsewhere =
    preview.status === "ready" && preview.preview.email !== user.email.toLowerCase();
  // The form describes the invitation below its own status, so a refusal
  // shows directly below the title.
  const canAccept =
    preview.status === "ready" && user.is_verified && !accepted && !invitedElsewhere;

  return (
    <Box>
      <Stack>
        <PageHeader title="Join an organisation" />
        {!canAccept && !accepted && about}

        {preview.status !== "ready" ? null : !user.is_verified ? (
          <PageStateMessage
            icon={<IconAlertTriangle />}
            colour="warning"
            title="Confirm your email address first"
            description="Your account exists on this Turva installation, but its email address is not yet confirmed. Confirm it, then reopen this invitation to review and accept organisation membership."
            recovery={
              <TextLink to="/verify-email" standalone>
                Confirm your email
              </TextLink>
            }
          />
        ) : accepted ? (
          <Stack>
            <FormStatus
              variant="success"
              title={
                preview.preview.as_administrator ? "Invitation accepted" : "Membership accepted"
              }
              description={
                preview.preview.as_administrator
                  ? `You are now the administrator of ${preview.preview.organisation_name}.`
                  : `You are now a member of ${preview.preview.organisation_name}. ${MEMBERSHIP_ONLY}`
              }
            />
            <ActionCard
              icon={<IconBuildingCommunity />}
              title={preview.preview.organisation_name}
              subtitle="See its members, their appointments and the safety files it has adopted."
              buttonLabel="Open your organisation"
              buttonUrl={`/organisations/${accepted}`}
              fullWidth
            />
          </Stack>
        ) : invitedElsewhere ? (
          <PageStateMessage
            icon={<IconAlertTriangle />}
            colour="warning"
            title="This invitation is for another address"
            description={`It was sent to ${preview.preview.email}, but you are signed in as ${user.email}. Sign out, then sign in as ${preview.preview.email} to accept it.`}
          />
        ) : (
          <Form<NoValues>
            defaultValues={{}}
            onSubmit={accept}
            submitLabel="Accept invitation"
            submittingLabel="Accepting…"
            blockNavigation={false}
          >
            <Stack>
              <FormStatus />
              {about}
              <BodyText>
                You are signed in to this Turva installation as {user.email}. Choose Accept
                invitation {invitedTo(preview.preview)} with this account.
              </BodyText>
              <BodyText>{grantNote(preview.preview)}</BodyText>
              <SubmitButton />
            </Stack>
          </Form>
        )}
      </Stack>
    </Box>
  );
}
