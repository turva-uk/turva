import { Box, Group, Stack } from "@mantine/core";
import { useState } from "react";
import { Controller } from "react-hook-form";
import { useNavigate, useParams } from "react-router";

import { api } from "../api/client";
import { ApiError } from "../api/client";
import type { FileTeamDetail, TeamMemberStatus } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { useSession } from "../auth/useSession";
import { FieldsetCard } from "../components/base-card";
import { SecondaryButton } from "../components/button";
import { CheckboxField, SelectField, TextAreaField } from "../components/form";
import { Form, FormStatus, SubmitButton, useFormContext } from "../components/form/Form";
import type { FormSubmitResult } from "../components/form/Form";
import { IconAlertCircle, IconAlertTriangle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { PageStateMessage } from "../components/page-message";
import { BodyText, ExternalTextLink, PageHeader } from "../components/typography";
import { usePageSublink } from "../components/navigation";
import TeamMembersTable from "../components/safety/TeamMembersTable";
import { useReplaceableMessage, type PageMessageInput } from "../components/page-message";
import { apiFailure } from "../lib/forms";
import { isConflict, takeBackMitigation } from "../lib/safety";

type Recorded = NonNullable<FileTeamDetail["team"]>;

/** A saved file team, as the file's page reports it. */
interface TeamSaved {
  /** Whether this save adopted the file into an organisation */
  adopted: boolean;
  /** The safety file's name */
  fileName: string;
  /** The organisation the file is now in */
  organisation: string;
  /** The accountable CSO's name */
  accountable: string;
}

/** The page message the file's page shows once a team is saved. */
function teamSavedMessage(saved: TeamSaved): PageMessageInput {
  if (saved.adopted) {
    return {
      variant: "success",
      title: "Adopted into the organisation",
      description: `${saved.fileName} is now in ${saved.organisation}, with ${saved.accountable} as its accountable CSO.`,
    };
  }

  return {
    variant: "success",
    title: "Clinical safety team saved",
    description: `${saved.accountable} is the accountable CSO for ${saved.fileName}, in ${saved.organisation}.`,
  };
}
type Person = Recorded["accountable"];

type TeamValues = {
  organisation_id: string;
  accountable_id: string;
  collaborator_ids: string[];
  reason: string;
};

// The collaborator group has no single field-error slot. Keep its server
// messages in the form status rather than assigning an invisible field error.
const FIELDS = ["organisation_id", "accountable_id", "reason"] as const;

/**
 * The collaborators in the order the server records them, by membership id.
 *
 * A box unticked and ticked again moves its person to the end of the list.
 * Kept in one order, the same people compare as unchanged, so pressing save
 * says "Nothing saved" rather than sending a team the server would not
 * record.
 */
function inRecordedOrder(ids: readonly string[]): string[] {
  return [...ids].sort();
}

export function FileTeamPage() {
  const { slug } = useParams();
  const { data, error, reload } = useApiResource<FileTeamDetail>(
    `/safety-files/${slug}/team/`,
    "That clinical safety team does not exist, or you do not have access to it.",
  );
  // Held here, not in the team below, which the reload after a removal
  // replaces: so a second removal replaces the first message.
  const showRemoved = useReplaceableMessage();

  if (error) {
    return (
      <Stack>
        <PageHeader title="Clinical safety team" />
        <PageStateMessage
          role="alert"
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load the clinical safety team"
          description={error}
        />
      </Stack>
    );
  }
  if (!data) return <PageSpinner label="Loading the clinical safety team" />;

  return <FileTeam key={slug} detail={data} reload={reload} onRemoved={showRemoved} />;
}

function TeamFields({
  detail,
  recorded,
}: {
  detail: FileTeamDetail;
  recorded: Recorded | null;
}) {
  const navigate = useNavigate();
  const { user } = useSession();
  const { methods } = useFormContext<TeamValues>();
  const { errors } = methods.formState;
  const values = methods.watch();
  const organisation = detail.choices.find((choice) => choice.id === values.organisation_id);
  const accountable = organisation?.csos.find((member) => member.id === values.accountable_id);

  return (
    <Stack gap="lg">
      <Controller
        control={methods.control}
        name="organisation_id"
        rules={{ required: "Choose the organisation for this file" }}
        render={({ field }) => (
          <SelectField
            label="Organisation for this file"
            placeholder="Select an organisation"
            description={
              organisation ? `${organisation.name} · reference ${organisation.id}` : undefined
            }
            required
            disabled={Boolean(recorded)}
            data={detail.choices.map((choice) => ({
              value: choice.id,
              label: `${choice.name} (${choice.id.slice(0, 8)})`,
            }))}
            value={field.value || null}
            onChange={(value) => {
              const id = value ?? "";
              const choice = detail.choices.find((candidate) => candidate.id === id);
              field.onChange(id);
              // Adopting names the person adopting as the first accountable
              // CSO, and a new organisation starts with no collaborators.
              methods.setValue(
                "accountable_id",
                choice?.csos.find((member) => member.user_id === user?.id)?.id ?? "",
                { shouldDirty: true },
              );
              methods.setValue("collaborator_ids", [], { shouldDirty: true });
            }}
            error={errors.organisation_id?.message}
          />
        )}
      />

      <Controller
        control={methods.control}
        name="accountable_id"
        // A guard: the page fills this in when adopting, and a recorded team
        // already has one. Only checked once an organisation is chosen, so an
        // empty organisation is not reported twice, the second time beside a
        // field the person cannot change.
        rules={{
          validate: (value, form) =>
            !form.organisation_id || Boolean(value) || "Choose the accountable CSO",
        }}
        render={({ field }) => (
          <SelectField
            label="One accountable CSO"
            placeholder="Select the accountable CSO"
            description={accountable ? `${accountable.name} (${accountable.email})` : undefined}
            required
            disabled={!recorded}
            data={(organisation?.csos ?? []).map((member) => ({
              value: member.id,
              label: `${member.name} (${member.email})`,
            }))}
            value={field.value || null}
            onChange={(value) => {
              const id = value ?? "";
              field.onChange(id);
              methods.setValue(
                "collaborator_ids",
                methods.getValues("collaborator_ids").filter((member) => member !== id),
                { shouldDirty: true },
              );
            }}
            error={errors.accountable_id?.message}
          />
        )}
      />

      <FieldsetCard
        legend="Explicitly named CSO collaborators"
        description="Every selected person can read and edit the whole file."
      >
        <Stack gap="md">
          <Controller
            control={methods.control}
            name="collaborator_ids"
            render={({ field }) => (
              <Stack gap="md">
                {(organisation?.csos ?? [])
                  .filter((member) => member.id !== values.accountable_id)
                  .map((member) => (
                    <CheckboxField
                      key={member.id}
                      label={member.name}
                      description={member.email}
                      checked={field.value.includes(member.id)}
                      onChange={(event) =>
                        field.onChange(
                          inRecordedOrder(
                            event.currentTarget.checked
                              ? [...field.value, member.id]
                              : field.value.filter((id) => id !== member.id),
                          ),
                        )
                      }
                    />
                  ))}
              </Stack>
            )}
          />
          {!organisation && (
            <BodyText>Select the organisation to see its currently appointed CSOs.</BodyText>
          )}
        </Stack>
      </FieldsetCard>

      <TextAreaField
        label="Reason for this team decision"
        required
        autosize
        minRows={3}
        maxLength={2000}
        {...methods.register("reason", { required: "Give a reason for this team decision" })}
        error={errors.reason?.message}
      />

      {/* Cancel goes back to the file this team belongs to; the form asks
          first if there are unsaved changes. */}
      <SubmitButton onCancel={() => void navigate(`/safety-files/${detail.slug}`)} />
    </Stack>
  );
}

function FileTeam({
  detail,
  reload,
  onRemoved,
}: {
  detail: FileTeamDetail;
  reload: () => void;
  /** Says under the page's title that access was removed, or clears it with null. */
  onRemoved: (message: PageMessageInput | null) => void;
}) {
  const navigate = useNavigate();
  const [removeError, setRemoveError] = useState<string | null>(null);

  // An administrator cannot open a mitigation's page, so this is where they
  // remove a member's access to one. The answer holds nothing of the
  // mitigation.
  async function removeAccess(member: TeamMemberStatus, mitigationId: string) {
    setRemoveError(null);
    onRemoved(null);

    try {
      await takeBackMitigation(detail.slug, mitigationId, member.membership_id, {
        reason: `Access removed for ${member.name} on the Clinical safety team page.`,
        expected_head: detail.head_sha,
      });
      // The page reads the team again, showing only its spinner, so the
      // message arrives with the updated table.
      onRemoved({
        variant: "success",
        title: "Access removed",
        description: `${member.name} can no longer read ${mitigationId}. They stay on this file's team.`,
      });
      reload();
    } catch (reason: unknown) {
      setRemoveError(
        isConflict(reason)
          ? "Somebody changed this safety file after you opened it. Nothing was saved. Reload the page and try again."
          : reason instanceof ApiError
            ? reason.message
            : "Something went wrong. Nothing was saved.",
      );
    }
  }

  const members = detail.members.length > 0 && (
    <TeamMembersTable
      members={detail.members}
      canRemoveAccess={detail.can_take_back}
      onRemoveAccess={removeAccess}
      error={removeError}
    />
  );
  const filePath = `/safety-files/${detail.slug}`;

  // The side bar shows where this page sits: the file beneath "Safety
  // files", and "Clinical safety team" beneath the file.
  usePageSublink([
    { parent: "/safety-files", to: filePath, label: detail.file_name },
    { parent: filePath, to: `${filePath}/team`, label: "Clinical safety team" },
  ]);

  const [refused, setRefused] = useState(false);
  const recorded = detail.team;
  const initialChoice = detail.choices.find(
    (choice) => choice.id === recorded?.organisation_id,
  );
  const current = (person: Person) =>
    initialChoice?.csos.some(
      (member) =>
        member.id === person.membership_id && member.appointment_id === person.appointment_id,
    ) ?? false;
  const expired =
    recorded !== null &&
    [recorded.accountable, ...recorded.collaborators].some((person) => !current(person));
  const path = `/safety-files/${detail.slug}`;

  // Back on the file's page, which says what was saved below its title, in
  // plain text: a link's colour cannot be read on the message's green.
  function saved(values: TeamValues) {
    const organisation = detail.choices.find((choice) => choice.id === values.organisation_id);
    const accountable = organisation?.csos.find(
      (member) => member.id === values.accountable_id,
    );

    return {
      flash: teamSavedMessage({
        adopted: recorded === null,
        fileName: detail.file_name,
        organisation: organisation?.name ?? "the organisation",
        accountable: accountable?.name ?? "the chosen CSO",
      }),
    };
  }

  async function save(values: TeamValues): Promise<FormSubmitResult<TeamValues>> {
    // The appointments as they were when this form opened, for the people
    // chosen. The server refuses the save if any has changed since.
    const organisation = detail.choices.find((choice) => choice.id === values.organisation_id);
    const selected = [values.accountable_id, ...values.collaborator_ids];
    const expected_appointments = Object.fromEntries(
      (organisation?.csos ?? [])
        .filter((member) => selected.includes(member.id))
        .map((member) => [member.id, member.appointment_id]),
    );

    setRefused(false);
    try {
      await api.put(`/safety-files/${detail.slug}/team/`, {
        ...values,
        expected_appointments,
        expected_head: detail.head_sha,
      });

      return { state: "success", message: { title: "Clinical safety team saved" } };
    } catch (error) {
      setRefused(true);

      return apiFailure<TeamValues>(error, "Could not save the clinical safety team", FIELDS);
    }
  }

  // Where there is a form, this sits below its status, so a failed save
  // shows directly below the title.
  const about = recorded ? (
    <Stack gap="xs">
      <BodyText>Recorded organisation: {recorded.organisation_name}</BodyText>
      <BodyText>
        Accountable CSO: {recorded.accountable.name} ({recorded.accountable.email})
      </BodyText>
      <BodyText>
        CSO collaborators:{" "}
        {recorded.collaborators
          .map((person) => `${person.name} (${person.email})`)
          .join(", ") || "None named"}
      </BodyText>
    </Stack>
  ) : (
    <BodyText>Adopting this file names you as its first accountable CSO.</BodyText>
  );

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={`Clinical safety team: ${detail.file_name}`} />

        {(!detail.can_manage || detail.choices.length === 0) && about}

        {!detail.can_manage ? (
          <PageStateMessage
            icon={<IconAlertTriangle />}
            colour="warning"
            title="You cannot manage this team"
            description="Only the legacy owner, current accountable CSO or organisation administrator may manage the team."
          />
        ) : detail.choices.length === 0 ? (
          <PageStateMessage
            icon={<IconAlertTriangle />}
            colour="warning"
            title="No eligible organisation appointment"
            description="Ask an administrator to invite you and appoint you as a CSO after you complete your profile declaration."
          />
        ) : (
          <Form<TeamValues>
            defaultValues={{
              organisation_id: recorded?.organisation_id ?? "",
              accountable_id:
                recorded && current(recorded.accountable)
                  ? recorded.accountable.membership_id
                  : "",
              collaborator_ids: inRecordedOrder(
                recorded?.collaborators.filter(current).map((person) => person.membership_id) ??
                  [],
              ),
              reason: recorded?.reason ?? "",
            }}
            onSubmit={save}
            // A recorded team the form shows whole: pressing save with
            // nothing changed would record the same team again. Where an
            // appointment is no longer current, the form left it out, so
            // even an untouched form changes the team, and is sent. An
            // adoption always is.
            unchanged={
              recorded && !expired
                ? {
                    title: "Nothing saved",
                    description: "The team was not changed, so there was nothing to save.",
                  }
                : undefined
            }
            onSuccess={(values) => void navigate(path, { state: saved(values) })}
            submitLabel={
              recorded ? "Save clinical safety team" : "Adopt file into this organisation"
            }
            submittingLabel="Saving…"
          >
            <Stack gap="lg">
              <FormStatus
                retainsDraft
                recovery={
                  refused && (
                    <ExternalTextLink href={`${path}/team`}>
                      Open the latest team in another tab without losing this draft
                    </ExternalTextLink>
                  )
                }
              />
              {about}
              {expired && (
                <PageStateMessage
                  icon={<IconAlertTriangle />}
                  colour="warning"
                  title="Some recorded appointments are no longer current"
                  description="Outdated appointments are not selected below. Reappointment does not restore file grants: deliberately select the current CSO appointments and save a new team decision."
                />
              )}
              <TeamFields detail={detail} recorded={recorded} />
            </Stack>
          </Form>
        )}

        {members}

        {/* With no form to cancel, the way back is to the file itself. */}
        {(!detail.can_manage || detail.choices.length === 0) && (
          <Group justify="flex-end">
            <SecondaryButton onClick={() => void navigate(filePath)}>
              Back to the safety file
            </SecondaryButton>
          </Group>
        )}
      </Stack>
    </Box>
  );
}
