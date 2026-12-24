import { Box, Stack } from "@mantine/core";
import { useRef, useState } from "react";

import { ApiError, api } from "../api/client";
import type { WaitingInvitation } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { useSession } from "../auth/useSession";
import ActionCard from "../components/action-card";
import { FormStatus } from "../components/form/Form";
import { IconAlertCircle, IconBuildingCommunity } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { PageStateMessage } from "../components/page-message";
import { usePageSublink } from "../components/navigation";
import { BodyText, EmptyState, PageHeader, TextLink } from "../components/typography";
import {
  MEMBERSHIP_ONLY,
  MEMBERSHIP_ONLY_EACH,
  WAITING_INVITATIONS_PATH,
  formatExpiry,
  isWaitingInvitationList,
} from "../lib/invitations";

const TRAIL = {
  parent: "/organisations",
  to: WAITING_INVITATIONS_PATH,
  label: "Your invitations",
};

type Outcome =
  | { state: "joined"; organisationId: string; organisationName: string }
  | { state: "failed"; message: string };

/**
 * The invitations waiting for the signed-in person's confirmed email
 * address, each with Accept invitation.
 *
 * Confirming the address proved the person can read the mailbox the
 * invitations were sent to, which is all the link's secret proves, so they
 * can accept here without finding the email again. Someone lands here
 * straight after confirming their email when one is waiting.
 */
export function WaitingInvitationsPage() {
  const { user } = useSession();
  const { data, error, refresh } = useApiResource<unknown>("/invitations/waiting/");
  const [accepting, setAccepting] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Set before the request, so a second press before the page redraws is
  // refused: a disabled button alone is not a guard.
  const busy = useRef(false);

  usePageSublink(TRAIL);

  const listed = isWaitingInvitationList(data) ? data.invitations : null;
  const malformed = data !== null && listed === null;

  async function accept(invitation: WaitingInvitation): Promise<void> {
    if (busy.current) return;
    busy.current = true;
    setAccepting(invitation.id);
    setOutcome(null);

    try {
      const result = await api.post<{ organisation_id: string }>(
        `/invitations/${invitation.id}/accept-waiting/`,
        {},
      );
      setOutcome({
        state: "joined",
        organisationId: result.organisation_id,
        organisationName: invitation.organisation_name,
      });
    } catch (cause) {
      const message =
        cause instanceof ApiError ? cause.message : "Something went wrong. Please try again.";
      setOutcome({ state: "failed", message });
    } finally {
      busy.current = false;
      setAccepting(null);
      // Read the list again either way: an accepted invitation leaves it,
      // and a refused one has usually just been cancelled or run out.
      refresh();
    }
  }

  return (
    <Box>
      <Stack>
        <PageHeader title="Your invitations" />

        {outcome?.state === "failed" && (
          <FormStatus
            variant="error"
            title="Could not accept the invitation"
            description={outcome.message}
          />
        )}
        {(error || malformed) && (
          <PageStateMessage
            role="alert"
            icon={<IconAlertCircle />}
            colour="alert"
            title="Could not load your invitations"
            description={error ?? "Something went wrong. Please try again."}
          />
        )}

        {outcome?.state === "joined" && (
          <Stack>
            <FormStatus
              variant="success"
              title="Membership accepted"
              description={`You are now a member of ${outcome.organisationName}. ${MEMBERSHIP_ONLY}`}
            />
            <ActionCard
              icon={<IconBuildingCommunity />}
              title={outcome.organisationName}
              subtitle="See its members, their appointments and the safety files it has adopted."
              buttonLabel="Open your organisation"
              buttonUrl={`/organisations/${outcome.organisationId}`}
            />
          </Stack>
        )}

        {!data && !error && <PageSpinner label="Checking your invitations" />}

        {listed && listed.length > 0 && (
          <Stack>
            {user && (
              <BodyText>
                {listed.length === 1
                  ? `This organisation has invited ${user.email} to join it. ${MEMBERSHIP_ONLY}`
                  : `These organisations have invited ${user.email} to join them. ${MEMBERSHIP_ONLY_EACH}`}
              </BodyText>
            )}
            {listed.map((invitation) => (
              <ActionCard
                key={invitation.id}
                icon={<IconBuildingCommunity />}
                title={invitation.organisation_name}
                subtitle={`${invitation.inviter_name} invited you. The invitation expires on ${formatExpiry(invitation.expires_at)}.`}
                buttonLabel={accepting === invitation.id ? "Accepting…" : "Accept invitation"}
                onClick={() => void accept(invitation)}
                disabled={accepting !== null}
              />
            ))}
          </Stack>
        )}

        {listed && listed.length === 0 && outcome?.state !== "joined" && (
          <Stack>
            <EmptyState>No invitations are waiting for you.</EmptyState>
            <TextLink to="/organisations" standalone>
              Open your organisations
            </TextLink>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
