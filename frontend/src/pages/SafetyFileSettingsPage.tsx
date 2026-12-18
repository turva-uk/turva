/**
 * The safety file settings page: the file's NDA (non-disclosure agreement)
 * setting (ADR 0011). It says whether the file is under an NDA, in an
 * `ActionCard`, and lets a CSO named on the file's team turn it on, or off
 * with a reason. Everyone else sees only whether it is on, with no button.
 * Each change is confirmed first, since it changes who may read the file. A
 * refusal is said inside the confirmation, which stays open with the reason
 * kept.
 *
 * It has a page of its own, reached by the last card on the safety file page,
 * whose words say only what the page is for, so it is there when it is needed
 * without being advertised. Its change saves at once, in its own commit, so it
 * is kept apart from forms such as the file team's, whose save it could be
 * mistaken for. The side bar's trail leads back to the safety file, so the
 * page has no back button.
 */

import { Box, Stack } from "@mantine/core";
import { useState } from "react";
import { useParams } from "react-router";

import { ApiError, api } from "../api/client";
import type { SafetyFileSettings } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import ActionCard from "../components/action-card";
import ConfirmModal from "../components/confirm-modal/ConfirmModal";
import { TextAreaField } from "../components/form";
import { IconAlertCircle, IconAlertTriangle, IconLock } from "../components/icons/appIcons";
import { BodyText, ErrorMessage, PageHeader, TextLink } from "../components/typography";

const SETTINGS_TITLE = "Safety file settings";

export function SafetyFileSettingsPage() {
  const { slug = "" } = useParams();
  const { data, error } = useApiResource<SafetyFileSettings>(
    `/safety-files/${slug}/confidentiality/`,
    "That safety file does not exist, or you do not have access to it.",
  );

  if (error) {
    return (
      <Stack>
        <PageHeader title={SETTINGS_TITLE} />
        <Box role="alert">
          <StateMessage
            icon={<IconAlertCircle />}
            colour="alert"
            title="Could not load the settings"
            description={error}
          />
        </Box>
      </Stack>
    );
  }
  if (!data) return <PageSpinner label="Loading the settings" />;

  return <Settings key={slug} settings={data} />;
}

function Settings({ settings }: { settings: SafetyFileSettings }) {
  // Each change moves the file on, so the next one is sent at the new version.
  const [nda, setNda] = useState({ underNda: settings.under_nda, head: settings.head_sha });
  const [opened, setOpened] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const filePath = `/safety-files/${settings.slug}`;

  usePageSublink([
    { parent: "/safety-files", to: filePath, label: settings.file_name },
    { parent: filePath, to: `${filePath}/settings`, label: SETTINGS_TITLE },
  ]);

  function close() {
    setOpened(false);
    setReasonError(null);
    setFailure(null);
  }

  // Throwing keeps the confirmation open, with what was typed.
  async function accept() {
    setFailure(null);
    if (nda.underNda && !reason.trim()) {
      setReasonError("Say why this file is no longer under an NDA.");
      throw new Error("A reason is needed");
    }
    setReasonError(null);

    try {
      const saved = await api.post<{ under_nda: boolean; head_sha: string }>(
        `${filePath}/confidentiality/`,
        {
          expected_head: nda.head,
          under_nda: !nda.underNda,
          reason: nda.underNda ? reason : "",
        },
      );
      setNda({ underNda: saved.under_nda, head: saved.head_sha });
      setReason("");
    } catch (cause) {
      setFailure(
        cause instanceof ApiError && cause.status === 409
          ? "The safety file changed after you opened this page, so the setting was not changed. Open the page again to see the latest version."
          : cause instanceof Error
            ? cause.message
            : "The setting was not changed.",
      );
      throw cause;
    }
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={`${settings.file_name}: ${SETTINGS_TITLE}`} />

        {settings.has_team ? (
          <>
            {/* No label means no button, for anyone who may not change it. */}
            <ActionCard
              icon={<IconLock />}
              title="Confidentiality"
              subtitle={
                nda.underNda
                  ? "This file is under a non-disclosure agreement (NDA). Turva never makes it public, and its PDF says it is not to be shared."
                  : "This file is not under a non-disclosure agreement (NDA)."
              }
              buttonLabel={
                settings.can_set_nda
                  ? nda.underNda
                    ? "Take it out of the NDA"
                    : "Mark it as under an NDA"
                  : undefined
              }
              onClick={() => setOpened(true)}
            />
            <ConfirmModal
              opened={opened}
              onClose={close}
              onAccept={accept}
              title={
                nda.underNda
                  ? "Take this file out of the NDA?"
                  : "Mark this file as under an NDA?"
              }
              acceptLabel={nda.underNda ? "Take it out" : "Mark it"}
              submittingLabel="Saving…"
              cancelLabel="Keep it as it is"
              icon={<IconAlertTriangle />}
              field={
                <Stack gap="sm">
                  {nda.underNda && (
                    <TextAreaField
                      label="Why it is no longer under an NDA"
                      required
                      autosize
                      minRows={3}
                      value={reason}
                      onChange={(event) => setReason(event.currentTarget.value)}
                      error={reasonError ?? undefined}
                    />
                  )}
                  {failure && <ErrorMessage>{failure}</ErrorMessage>}
                </Stack>
              }
            >
              {nda.underNda
                ? "The file can then be made public again. Every supplier document already in its history stays there, so say why sharing is now allowed."
                : "Use this only when a supplier's terms require it. Turva will never make the file public, and its PDF will say it is not to be shared."}
            </ConfirmModal>
          </>
        ) : (
          <BodyText>
            This file has no clinical safety team yet, so it has no settings to change. Its
            settings can be changed once it is adopted into an organisation on the{" "}
            <TextLink to={`${filePath}/team`}>clinical safety team page</TextLink>.
          </BodyText>
        )}
      </Stack>
    </Box>
  );
}
