import { Box, SimpleGrid, Stack } from "@mantine/core";
import { useState } from "react";
import { Controller } from "react-hook-form";
import { useNavigate, useParams } from "react-router";

import { ApiError, api } from "../api/client";
import type {
  AdministratorInvitation,
  NotActivatedOrganisation,
  OrganisationDetail,
  OrganisationInvitation,
  OrganisationMember,
  Standard,
} from "../api/types";
import { useApiResource } from "../api/useApiResource";
import ActionCard from "../components/action-card";
import { NotActivatedBadge } from "../components/badge";
import { BaseCard, FieldsetCard } from "../components/base-card";
import { ExtraButton, SecondaryButton } from "../components/button";
import ConfirmModal from "../components/confirm-modal/ConfirmModal";
import { CheckboxField, EMAIL_PATTERN, EmailField, TextField } from "../components/form";
import { FormModal } from "../components/form-modal";
import { Form, FormStatus, SubmitButton, useFormContext } from "../components/form/Form";
import type { FormSubmitResult } from "../components/form/Form";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconMail,
  IconMailPlus,
  IconPencil,
  IconX,
} from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { GuidanceNote } from "../components/message-cards";
import { PageStateMessage } from "../components/page-message";
import {
  DataTable,
  DataTableControlled,
  filterGroups,
  type FilterGroup,
} from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import {
  BodyText,
  ErrorMessage,
  ExternalTextLink,
  Heading,
  PageHeader,
} from "../components/typography";
import { usePageSublink } from "../components/navigation";
import { GUIDE_STANDARDS, STANDARD_TITLES } from "../guides/registry";
import { apiFailure } from "../lib/forms";
import { usePageMessage, useReplaceableMessage } from "../components/page-message";
import { type RoleValues, whatChanged } from "./roleChanges";

const NOT_FOUND = "That organisation does not exist, or you are not an active member.";

export function OrganisationPage() {
  const { organisationId } = useParams();
  const { data, error, refresh } = useApiResource<
    OrganisationDetail | NotActivatedOrganisation
  >(`/organisations/${organisationId}/`, NOT_FOUND);
  // The organisation's name sits under "Organisations" in the side bar, in
  // place of a link back to the list.
  usePageSublink(
    data
      ? { parent: "/organisations", to: `/organisations/${data.id}`, label: data.name }
      : null,
  );

  if (error) {
    return (
      <Stack>
        <PageHeader title="Organisation" />
        <PageStateMessage
          role="alert"
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load that organisation"
          description={error}
        />
      </Stack>
    );
  }
  if (!data) return <PageSpinner label="Loading the organisation" />;
  // Only the operator is sent an organisation not activated yet.
  if (data.membership === null) return <WaitingOrganisation data={data} refresh={refresh} />;

  return <Organisation key={data.id} initial={data} />;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** Where the administrator invitation stands, in a sentence. */
function invitationState(invitation: AdministratorInvitation): string {
  const sent = `An invitation was sent to ${invitation.email} on ${formatDate(invitation.created_at)}`;

  if (invitation.state === "withdrawn") return `${sent}. It was withdrawn.`;
  if (invitation.state === "expired")
    return `${sent}. It expired on ${formatDate(invitation.expires_at)}.`;

  return `${sent}. It expires on ${formatDate(invitation.expires_at)}.`;
}

/** What the server answers once an administrator invitation is sent again. */
interface Resent {
  administrator_invitation: AdministratorInvitation;
  email_sent: boolean;
}

type EmailValues = { email: string };

/**
 * The operator's view of an organisation they added, until its first
 * administrator joins: where the invitation stands, and sending it again or
 * withdrawing it. Once it is activated the organisation is its
 * administrators' alone, so a refusal saying so reloads the page, which is
 * then not found.
 */
function WaitingOrganisation({
  data,
  refresh,
}: {
  data: NotActivatedOrganisation;
  refresh: () => void;
}) {
  const invitation = data.administrator_invitation;
  const [sending, setSending] = useState(false);
  const [sendFailure, setSendFailure] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const showOutcome = useReplaceableMessage();
  const path = `/organisations/${data.id}/administrator-invitation/`;

  /** Read the organisation again; one activated meanwhile is then not found. */
  function afterRefusal(error: unknown) {
    if (error instanceof ApiError && error.status === 409) refresh();
  }

  async function send(email: string): Promise<Resent> {
    const result = await api.post<Resent>(path, { email });
    refresh();

    return result;
  }

  async function sendAgain() {
    if (!invitation) return;

    setSending(true);
    setSendFailure(null);
    showOutcome(null);
    try {
      const result = await send(invitation.email);
      showOutcome(
        result.email_sent
          ? {
              variant: "success",
              title: "Invitation sent again",
              description: `A new invitation was sent to ${invitation.email}. The earlier link no longer works.`,
            }
          : {
              variant: "partial_success",
              title: "Invitation recorded, email not sent",
              description:
                "The new invitation was recorded, but its email could not be sent. Check mail delivery and try again after ten minutes.",
            },
      );
    } catch (error) {
      setSendFailure(
        error instanceof ApiError ? error.message : "Something went wrong. Try again.",
      );
      afterRefusal(error);
    } finally {
      setSending(false);
    }
  }

  async function sendElsewhere(values: EmailValues): Promise<FormSubmitResult<EmailValues>> {
    try {
      const result = await send(values.email);

      return result.email_sent
        ? {
            state: "success",
            message: {
              title: "Invitation sent",
              description: `An invitation was sent to ${values.email}. Any earlier link no longer works.`,
            },
          }
        : {
            state: "partial_success",
            message: {
              title: "Invitation recorded, email not sent",
              description:
                "The invitation was recorded, but its email could not be sent. Check mail delivery and try again after ten minutes.",
            },
          };
    } catch (error) {
      afterRefusal(error);
      return apiFailure<EmailValues>(error, "Could not send the invitation", ["email"]);
    }
  }

  async function withdraw(): Promise<FormSubmitResult<Record<string, never>>> {
    try {
      await api.post(`${path}withdraw/`);
      refresh();

      return {
        state: "success",
        message: {
          title: "Invitation withdrawn",
          description:
            "Its link no longer works. The organisation stays, not activated, so you can invite someone else.",
        },
      };
    } catch (error) {
      afterRefusal(error);
      return apiFailure<Record<string, never>>(error, "Could not withdraw the invitation", []);
    }
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader
          title={data.name}
          subtitle={`Organisation reference: ${data.id}`}
          action={<NotActivatedBadge />}
          actionAlign="center"
        />

        <Stack gap="sm">
          <Heading>Waiting for its first administrator</Heading>
          <BodyText>
            {invitation
              ? invitationState(invitation)
              : "No administrator invitation has been sent yet."}
          </BodyText>
          <BodyText>
            The organisation is activated when they accept. Until then only you can see it.
          </BodyText>
          {sendFailure && <ErrorMessage>{sendFailure}</ErrorMessage>}
        </Stack>

        {/* Each action has a card of its own, so withdrawing never sits
            beside sending, and all four read two by two. */}
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          {invitation && (
            <ActionCard
              icon={<IconMail />}
              title="Send again"
              subtitle={`Send the invitation to ${invitation.email} again. The earlier link stops working.`}
              buttonLabel={sending ? "Sending…" : "Send again"}
              disabled={sending}
              onClick={() => void sendAgain()}
              fullWidth
            />
          )}
          <ActionCard
            icon={<IconMailPlus />}
            title="Send to a different email"
            subtitle="Invite someone else to be its first administrator. Any earlier link stops working."
            buttonLabel="Send to a different email"
            onClick={() => setChanging(true)}
            fullWidth
          />
          {invitation?.state === "outstanding" && (
            <ActionCard
              icon={<IconX />}
              title="Withdraw invitation"
              subtitle={`The invitation to ${invitation.email} stops working. The organisation stays, not activated.`}
              buttonLabel="Withdraw invitation"
              buttonDestructive
              onClick={() => setWithdrawing(true)}
              fullWidth
            />
          )}
          {/* Until it is activated, only the operator renames it, and
              nobody can afterwards. */}
          <RenameOrganisation organisationId={data.id} name={data.name} onRenamed={refresh} />
        </SimpleGrid>
      </Stack>

      <FormModal<EmailValues>
        opened={changing}
        onClose={() => setChanging(false)}
        title="Send to a different email"
        intro="A new invitation goes to this address, and any earlier link stops working."
        defaultValues={{ email: "" }}
        onSubmit={sendElsewhere}
        submitLabel="Send invitation"
        submittingLabel="Sending…"
      >
        <AdministratorEmailField />
      </FormModal>

      <FormModal<Record<string, never>>
        opened={withdrawing}
        onClose={() => setWithdrawing(false)}
        title="Withdraw this invitation?"
        intro={`The invitation to ${invitation?.email ?? "its administrator"} will stop working. The organisation stays, not activated.`}
        defaultValues={{}}
        onSubmit={withdraw}
        submitLabel="Withdraw invitation"
        submittingLabel="Withdrawing…"
      >
        {null}
      </FormModal>
    </Box>
  );
}

type NameValues = { name: string };

/**
 * Rename an organisation not activated yet, from an action card and its
 * pop-up. It sends the name it opened with, so a rename made since is
 * refused rather than overwritten, and the draft is kept. Once activated
 * the organisation cannot be renamed, since its name is then in its safety
 * files' documents.
 */
function RenameOrganisation({
  organisationId,
  name,
  onRenamed,
}: {
  organisationId: string;
  name: string;
  onRenamed: () => void | Promise<void>;
}) {
  const [opened, setOpened] = useState(false);
  const showRenamed = useReplaceableMessage();

  async function rename(values: NameValues): Promise<FormSubmitResult<NameValues>> {
    showRenamed(null);
    try {
      const result = await api.put<{ id: string; name: string }>(
        `/organisations/${organisationId}/name/`,
        { expected: name, name: values.name },
      );
      await onRenamed();
      showRenamed({
        variant: "success",
        title: "Organisation renamed",
        description: `It is now called ${result.name}.`,
      });

      return { state: "success", message: { title: "Organisation renamed" } };
    } catch (error) {
      return apiFailure<NameValues>(error, "Could not rename the organisation", ["name"]);
    }
  }

  return (
    <>
      <ActionCard
        icon={<IconPencil />}
        title="Rename"
        subtitle="Change the organisation's name. It cannot be renamed once it is activated."
        buttonLabel="Rename"
        onClick={() => setOpened(true)}
        fullWidth
      />
      <FormModal<NameValues>
        opened={opened}
        onClose={() => setOpened(false)}
        title="Rename organisation"
        intro="An organisation cannot be renamed once it is activated."
        defaultValues={{ name }}
        onSubmit={rename}
        submitLabel="Rename"
        submittingLabel="Renaming…"
        closeOnSuccess
      >
        <OrganisationNameField />
      </FormModal>
    </>
  );
}

function OrganisationNameField() {
  const { methods } = useFormContext<NameValues>();

  return (
    <TextField
      label="Organisation name"
      required
      data-autofocus
      {...methods.register("name", {
        required: "Enter the organisation's name",
        validate: (value) => value.trim() !== "" || "Enter the organisation's name",
      })}
      error={methods.formState.errors.name?.message}
    />
  );
}

function AdministratorEmailField() {
  const { methods } = useFormContext<EmailValues>();

  return (
    <EmailField
      label="Administrator's email"
      required
      data-autofocus
      {...methods.register("email", {
        required: "Enter the email address of its first administrator",
        pattern: EMAIL_PATTERN,
      })}
      error={methods.formState.errors.email?.message}
    />
  );
}

function Organisation({ initial }: { initial: OrganisationDetail }) {
  const [data, setData] = useState(initial);
  const [refreshFailed, setRefreshFailed] = useState(false);

  async function reload() {
    try {
      setData(await api.get<OrganisationDetail>(`/organisations/${data.id}/`));
      setRefreshFailed(false);
    } catch {
      // The write has already succeeded. A failed follow-up read must not
      // masquerade as a failed save or silently discard other role drafts.
      setRefreshFailed(true);
    }
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={data.name} subtitle={`Organisation reference: ${data.id}`} />

        {refreshFailed && (
          <PageStateMessage
            role="alert"
            icon={<IconAlertTriangle />}
            colour="warning"
            title="Change recorded; view not refreshed"
            description="The change was recorded, but Turva could not reload this organisation. These forms may now be stale. Do not repeat the save blindly."
            recovery={
              <ExternalTextLink href={`/organisations/${data.id}`}>
                Open the latest organisation in another tab without losing other unsaved role
                changes
              </ExternalTextLink>
            }
          />
        )}

        <BodyText>
          Administration manages membership and CSO appointments. Only currently appointed CSOs
          named on a file may edit its safety evidence.
        </BodyText>
        <Heading>Members and appointments</Heading>

        {data.membership.is_administrator ? (
          <AdministratorView data={data} onSaved={reload} />
        ) : (
          <>
            {/* The server lists only these for a member who is neither an
                administrator nor an eligible CSO (TH-005), so say why the list is short. */}
            {!data.membership.eligible_cso && (
              <BodyText>
                You see yourself and the organisation&apos;s administrators. Ask an
                administrator about anyone else.
              </BodyText>
            )}
            <MembersTable members={data.members} />
          </>
        )}

        <Standards key={data.standards.join(",")} data={data} onSaved={reload} />
      </Stack>
    </Box>
  );
}

type StandardValues = Record<Standard, boolean>;

/** The standards ticked, in Turva's order. */
function chosenStandards(values: StandardValues): Standard[] {
  return GUIDE_STANDARDS.filter((standard) => values[standard]);
}

/** The standards' names, as a sentence lists them. */
function standardNames(standards: readonly Standard[]): string {
  return standards.map((standard) => STANDARD_TITLES[standard]).join(" and ");
}

/**
 * The standards the organisation works to, which choose the guides its
 * members see. An administrator changes them; anyone else reads them.
 */
function Standards({
  data,
  onSaved,
}: {
  data: OrganisationDetail;
  onSaved: () => Promise<void>;
}) {
  const { showMessage } = usePageMessage();

  if (!data.membership.is_administrator) {
    return (
      <Stack gap="sm">
        <Heading>Standards</Heading>
        <BodyText>
          This organisation uses {standardNames(data.standards)}. Its members see the guides for
          these standards.
        </BodyText>
      </Stack>
    );
  }

  async function save(values: StandardValues): Promise<FormSubmitResult<StandardValues>> {
    const standards = chosenStandards(values);
    if (standards.length === 0) {
      return {
        state: "validation_error",
        message: {
          title: "Choose at least one standard",
          description: "An organisation works to at least one standard.",
        },
      };
    }

    try {
      await api.put(`/organisations/${data.id}/standards/`, {
        expected_standards: data.standards,
        standards,
      });
      await onSaved();

      // Said under the page's title: the reload above rebuilt this form.
      const saved = {
        title: "Standards saved",
        description: `This organisation uses ${standardNames(standards)}.`,
      };
      showMessage({ variant: "success", ...saved });

      return { state: "success", message: saved };
    } catch (error) {
      return apiFailure<StandardValues>(error, "Could not save the standards", GUIDE_STANDARDS);
    }
  }

  // A fieldset, so the tick boxes are read out as one group under its name.
  return (
    <Stack gap="sm">
      <Heading>Standards</Heading>
      <FieldsetCard
        legend="Standards this organisation works to"
        description="Its members see the guides for these standards. A safety file keeps its own standard whatever is chosen here."
      >
        <Form<StandardValues>
          defaultValues={{
            DCB0160: data.standards.includes("DCB0160"),
            DCB0129: data.standards.includes("DCB0129"),
          }}
          onSubmit={save}
          unchanged={{
            title: "Nothing saved",
            description: "No standard was changed, so there was nothing to save.",
          }}
          submitLabel="Save standards"
          submittingLabel="Saving…"
        >
          <Stack gap="md">
            <FormStatus retainsDraft />
            <StandardFields />
          </Stack>
        </Form>
      </FieldsetCard>
    </Stack>
  );
}

function StandardFields() {
  const { methods } = useFormContext<StandardValues>();

  return (
    <Stack gap="md">
      {GUIDE_STANDARDS.map((standard) => (
        <CheckboxField
          key={standard}
          label={STANDARD_TITLES[standard]}
          {...methods.register(standard)}
        />
      ))}
      <SubmitButton />
    </Stack>
  );
}

function AdministratorView({
  data,
  onSaved,
}: {
  data: OrganisationDetail;
  onSaved: () => Promise<void>;
}) {
  const navigate = useNavigate();

  return (
    <Stack gap="lg">
      <GuidanceNote
        icon={<IconAlertTriangle />}
        colour="warning"
        title="Appointment is not professional verification"
        description="Check competence through your organisation's own governance. Turva requires the person's verified email and profile declaration, but does not check the public register. Removing membership or a CSO appointment revokes private file access; reappointment does not restore old file grants."
      />

      {data.members.map((member) => (
        <MemberRoles
          key={`${member.id}:${member.revision}`}
          member={member}
          organisationId={data.id}
          onSaved={onSaved}
        />
      ))}

      <BaseCard>
        <Stack gap="sm">
          <Heading>Invitations</Heading>
          <InvitationsTable
            invitations={data.invitations}
            organisationId={data.id}
            onSaved={onSaved}
          />
        </Stack>
      </BaseCard>

      <BaseCard>
        <Stack gap="sm">
          <Heading>This organisation&apos;s safety files</Heading>
          <BodyText>
            Choose who leads and works on each safety file this organisation has adopted. You
            can change a file's clinical safety team here, but not read its hazards or make
            safety judgements. A file appears once its owner adopts it into this organisation.
          </BodyText>
          <DataTable<AdoptedFile>
            data={data.files ?? []}
            columns={FILE_COLUMNS}
            getRowKey={(file) => file.slug}
            onRowClick={(file) => void navigate(`/safety-files/${file.slug}/team`)}
            label="Adopted safety files"
            emptyMessage="No files have been adopted into this organisation."
          />
        </Stack>
      </BaseCard>

      <BaseCard>
        <Stack gap="sm">
          <Heading>Recent administration history</Heading>
          <BodyText>
            Operational history, not the safety evidence audit trail. Clinical safety team
            decisions and clinical changes are attributed in each file&apos;s history.
          </BodyText>
          <DataTableControlled<AdministrationEvent>
            data={data.events ?? []}
            searchFields={(event) => [event.action, event.subject, event.actor__email]}
            columns={EVENT_COLUMNS}
            getRowKey={(event) => `${event.created_at}:${event.action}:${event.subject}`}
            label="Administration history"
            emptyMessage="No administration events recorded."
          />
        </Stack>
      </BaseCard>
    </Stack>
  );
}

type AdoptedFile = NonNullable<OrganisationDetail["files"]>[number];

// The server sends the files newest first, which is the order shown until
// a heading is chosen.
const FILE_COLUMNS: Column<AdoptedFile>[] = [
  { header: "Safety file", render: (file) => file.name, accessor: (file) => file.name },
  {
    header: "Last updated",
    render: (file) =>
      file.last_updated
        ? new Date(file.last_updated).toLocaleString("en-GB", {
            dateStyle: "short",
            timeStyle: "short",
          })
        : "Not known",
    accessor: (file) => (file.last_updated ? new Date(file.last_updated) : null),
  },
];

type AdministrationEvent = NonNullable<OrganisationDetail["events"]>[number];

const EVENT_COLUMNS: Column<AdministrationEvent>[] = [
  {
    header: "When",
    // Hours and minutes, as the safety file history shows them: seconds add
    // nothing to an administration record.
    render: (event) =>
      new Date(event.created_at).toLocaleString("en-GB", {
        dateStyle: "short",
        timeStyle: "short",
      }),
    accessor: (event) => new Date(event.created_at),
  },
  { header: "Action", render: (event) => event.action, accessor: (event) => event.action },
  // Names, not email addresses. An invitation to somebody who has not
  // joined has no name to show, so it keeps the address it was sent to.
  {
    header: "Subject",
    render: (event) => event.subject_name ?? event.subject,
    accessor: (event) => event.subject_name ?? event.subject,
  },
  {
    header: "By",
    render: (event) => event.actor_name ?? event.actor__email,
    accessor: (event) => event.actor_name ?? event.actor__email,
  },
];

/** Where a member's CSO appointment stands, as a member who is not an administrator sees it. */
function appointmentOf(member: OrganisationMember): string {
  if (member.eligible_cso) return "Appointed (not professional verification)";
  if (member.is_cso) return "Appointment needs review";

  return "Not appointed";
}

/** Whether a member administers the organisation. */
function administrationOf(member: OrganisationMember): string {
  return member.is_administrator ? "Administrator" : "Member";
}

const MEMBER_COLUMNS: Column<OrganisationMember>[] = [
  {
    header: "Person",
    render: (member) => `${member.name}, ${member.email}`,
    accessor: (member) => member.name,
  },
  { header: "Administration", render: administrationOf, accessor: administrationOf },
  { header: "CSO appointment", render: appointmentOf, accessor: appointmentOf },
];

const MEMBER_FILTERS: FilterGroup<OrganisationMember>[] = [
  {
    key: "administration",
    label: "Administration",
    valueOf: administrationOf,
    values: ["Administrator", "Member"],
  },
  {
    key: "appointment",
    label: "CSO appointment",
    valueOf: appointmentOf,
    values: [
      "Appointed (not professional verification)",
      "Appointment needs review",
      "Not appointed",
    ],
  },
];

function MembersTable({ members }: { members: OrganisationMember[] }) {
  return (
    <DataTableControlled<OrganisationMember>
      data={members}
      {...filterGroups(members, MEMBER_FILTERS)}
      filterLabel="Filter members"
      filterAriaLabel="Filter members"
      searchFields={(member) => [member.name, member.email]}
      columns={MEMBER_COLUMNS}
      getRowKey={(member) => member.id}
      label="Members of this organisation"
      emptyMessage="No active members."
    />
  );
}

const ROLE_FIELDS = ["active", "is_administrator", "is_cso"] as const;

/** What the member's roles say now, before any change. */
function roleStatus(member: OrganisationMember): string {
  if (!member.active) return "Membership removed. Send a new invitation to rejoin.";
  if (member.eligible_cso) {
    return "Current CSO appointment. Professional competence is not verified by Turva.";
  }
  if (member.is_cso) {
    return "The recorded CSO appointment is no longer eligible. Check the profile declaration and explicitly reappoint if appropriate.";
  }

  return "No CSO appointment.";
}

/** Whether saving these values takes a role away from the member. */
function removesARole(member: OrganisationMember, values: RoleValues): boolean {
  return (
    (member.active && !values.active) ||
    (member.is_cso && !values.is_cso) ||
    (member.is_administrator && !values.is_administrator)
  );
}

/** What the member will lose, and what that means for their file access. */
function whatIsLost(member: OrganisationMember, values: RoleValues): string {
  if (member.active && !values.active) {
    return `${member.name} will lose their membership of this organisation, and every role in it. That removes their private file access. Old CSO file grants will not return if they rejoin.`;
  }

  const losesCso = member.is_cso && !values.is_cso;
  const lost = [
    ...(losesCso ? ["their CSO appointment"] : []),
    ...(member.is_administrator && !values.is_administrator ? ["administrator status"] : []),
  ];
  const consequence = losesCso
    ? "Removing a CSO appointment removes private file access. Old CSO file grants will not return on reappointment."
    : "Removing administrator status alone does not change file access.";

  return `${member.name} will lose ${lost.join(" and ")}. ${consequence}`;
}

function RoleFields({ member }: { member: OrganisationMember }) {
  const { methods } = useFormContext<RoleValues>();
  const values = methods.watch();

  return (
    <Stack gap="md">
      <Controller
        control={methods.control}
        name="active"
        render={({ field }) => (
          <CheckboxField
            label="Membership active"
            disabled={!member.active}
            checked={field.value}
            onChange={(event) => {
              const active = event.currentTarget.checked;
              field.onChange(active);
              if (!active) {
                methods.setValue("is_administrator", false, { shouldDirty: true });
                methods.setValue("is_cso", false, { shouldDirty: true });
              }
            }}
          />
        )}
      />
      <CheckboxField
        label="Organisation administrator"
        disabled={!values.active}
        {...methods.register("is_administrator")}
      />
      <CheckboxField
        label="Appointed Clinical Safety Officer"
        description="The person must first complete their own profile declaration."
        disabled={!values.active}
        {...methods.register("is_cso")}
      />
      <SubmitButton disabled={!member.active} />
    </Stack>
  );
}

function MemberRoles({
  member,
  organisationId,
  onSaved,
}: {
  member: OrganisationMember;
  organisationId: string;
  onSaved: () => Promise<void>;
}) {
  const { showMessage } = usePageMessage();

  async function save(values: RoleValues): Promise<FormSubmitResult<RoleValues>> {
    try {
      await api.patch(`/organisations/${organisationId}/members/${member.id}/`, {
        ...values,
        expected_revision: member.revision,
      });
      await onSaved();

      // Said under the page's title: the reload above rebuilt this form,
      // and would have thrown its own message away with it.
      const saved = {
        title: `Roles saved for ${member.name}`,
        description: whatChanged(member, values),
      };
      showMessage({ variant: "success", ...saved });

      return { state: "success", message: saved };
    } catch (error) {
      return apiFailure<RoleValues>(
        error,
        `Could not save roles for ${member.name}`,
        ROLE_FIELDS,
      );
    }
  }

  return (
    <FieldsetCard legend={member.name} description={member.email}>
      <Stack gap="sm">
        <BodyText>{roleStatus(member)}</BodyText>
        <Form<RoleValues>
          defaultValues={{
            active: member.active,
            is_administrator: member.is_administrator,
            is_cso: member.is_cso,
          }}
          onSubmit={save}
          unchanged={{
            title: "Nothing saved",
            description: `No role was changed for ${member.name}, so there was nothing to save.`,
          }}
          submitLabel={`Save roles for ${member.name}`}
          submittingLabel="Saving…"
          confirm={{
            // Only taking a role away asks first; adding one saves at once.
            when: (values) => removesARole(member, values),
            title: `Change roles for ${member.name}?`,
            children: (values) => whatIsLost(member, values),
            acceptLabel: "Save role changes",
            submittingLabel: "Saving…",
            cancelLabel: "Keep current roles",
          }}
        >
          <Stack gap="md">
            <FormStatus retainsDraft />
            <RoleFields member={member} />
          </Stack>
        </Form>
      </Stack>
    </FieldsetCard>
  );
}

type InviteValues = { email: string };

function InviteFields() {
  const { methods } = useFormContext<InviteValues>();

  return (
    <EmailField
      label="Invitee's email address"
      required
      data-autofocus
      {...methods.register("email", {
        required: "Enter the invitee's email address",
        pattern: EMAIL_PATTERN,
      })}
      error={methods.formState.errors.email?.message}
    />
  );
}

function InviteModal({
  organisationId,
  opened,
  onClose,
  onSaved,
}: {
  organisationId: string;
  opened: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  async function invite(values: InviteValues): Promise<FormSubmitResult<InviteValues>> {
    try {
      const result = await api.post<{ email_sent: boolean }>(
        `/organisations/${organisationId}/invitations/`,
        values,
      );
      await onSaved();

      if (result.email_sent) {
        return {
          state: "success",
          message: {
            title: "Invitation sent",
            description: "The invitation email has been sent. It expires in seven days.",
          },
        };
      }

      return {
        state: "partial_success",
        message: {
          title: "Invitation recorded, email not sent",
          description:
            "The invitation was recorded, but its email could not be sent. Check mail delivery and try again after ten minutes.",
        },
      };
    } catch (error) {
      return apiFailure<InviteValues>(error, "Could not invite this member", ["email"]);
    }
  }

  return (
    <FormModal<InviteValues>
      opened={opened}
      onClose={onClose}
      title="Invite a member"
      intro="An invitation grants membership only after the recipient accepts using the same verified email address. It does not appoint a CSO or share a safety file."
      defaultValues={{ email: "" }}
      onSubmit={invite}
      submitLabel="Send membership invitation"
      submittingLabel="Sending…"
    >
      <InviteFields />
    </FormModal>
  );
}

/** Where an invitation stands, as of when the page was opened. */
function invitationStatus(invitation: OrganisationInvitation, openedAt: number): string {
  if (invitation.accepted_at) return "Accepted";
  if (invitation.revoked_at) return "Revoked";
  if (Date.parse(invitation.expires_at) <= openedAt) return "Expired";

  return "Pending";
}

function InvitationsTable({
  invitations,
  organisationId,
  onSaved,
}: {
  /** Undefined when the organisation's details arrived without them. */
  invitations: OrganisationInvitation[] | undefined;
  organisationId: string;
  onSaved: () => Promise<void>;
}) {
  const [openedAt] = useState(() => Date.now());
  const [revoking, setRevoking] = useState<OrganisationInvitation | null>(null);
  const [inviting, setInviting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const showRevoked = useReplaceableMessage();

  async function revoke() {
    if (!revoking) return;

    const { email } = revoking;
    setFailure(null);
    showRevoked(null);

    try {
      await api.post(`/organisations/${organisationId}/invitations/${revoking.id}/revoke/`);
      await onSaved();
      setRevoking(null);
      // Said under the page's title once the reload has finished, so the
      // table already shows the change. A refused revoke never reaches here.
      showRevoked({
        variant: "success",
        title: "Invitation revoked",
        description: `The invitation to ${email} can no longer be accepted. It does not remove an existing membership.`,
      });
    } catch (error) {
      setRevoking(null);
      setFailure(
        error instanceof ApiError ? error.message : "Something went wrong. Try again.",
      );
    }
  }

  const columns: Column<OrganisationInvitation>[] = [
    { header: "Email", render: (invitation) => invitation.email, accessor: (i) => i.email },
    {
      header: "Status",
      render: (invitation) => invitationStatus(invitation, openedAt),
      accessor: (invitation) => invitationStatus(invitation, openedAt),
    },
    {
      header: "Action",
      render: (invitation) =>
        // Starts at the cell's left edge, under the "Action" heading.
        invitationStatus(invitation, openedAt) === "Pending" ? (
          <SecondaryButton
            onClick={() => setRevoking(invitation)}
            aria-label={`Revoke invitation to ${invitation.email}`}
          >
            Revoke
          </SecondaryButton>
        ) : null,
    },
  ];

  return (
    <Stack gap="sm">
      {failure && (
        <FormStatus
          variant="error"
          title="Could not revoke invitation"
          description={failure}
          onDismiss={() => setFailure(null)}
        />
      )}
      {/* The card shows under the page's title; the reason stays beside the table too. */}
      {failure && <ErrorMessage>{failure}</ErrorMessage>}
      <DataTableControlled<OrganisationInvitation>
        data={invitations ?? []}
        // A list that never arrived is not an empty one, so it says so
        // rather than offering the first invitation.
        error={
          invitations
            ? null
            : "Turva could not load this organisation's invitations. Reload the page to try again."
        }
        {...filterGroups(invitations ?? [], [
          {
            key: "status",
            label: "Status",
            valueOf: (invitation) => invitationStatus(invitation, openedAt),
            values: ["Pending", "Accepted", "Revoked", "Expired"],
          },
        ])}
        filterLabel="Filter invitations"
        filterAriaLabel="Filter invitations"
        searchFields={(invitation) => [invitation.email]}
        columns={columns}
        getRowKey={(invitation) => invitation.id}
        label="Invitations"
        action={
          <ExtraButton
            aria-label="Invite a member"
            icon={<IconMailPlus />}
            onClick={() => setInviting(true)}
          />
        }
        // Only administrators see this list, so the card needs no check of
        // its own. Revoked, expired and accepted invitations stay listed, so
        // it shows only before the first invitation.
        emptyAction={
          <ActionCard
            icon={<IconMailPlus />}
            title="No invitations sent yet"
            subtitle="An invitation grants membership once it is accepted from the same verified email address."
            buttonLabel="Invite a member"
            onClick={() => setInviting(true)}
          />
        }
      />
      <InviteModal
        organisationId={organisationId}
        opened={inviting}
        onClose={() => setInviting(false)}
        onSaved={onSaved}
      />
      <ConfirmModal
        opened={revoking !== null}
        onClose={() => setRevoking(null)}
        onAccept={revoke}
        title="Revoke this invitation?"
        acceptLabel="Revoke invitation"
        submittingLabel="Revoking…"
        cancelLabel="Keep invitation"
        destructive
      >
        This prevents the invitation to {revoking?.email} being accepted. It does not remove an
        existing membership.
      </ConfirmModal>
    </Stack>
  );
}
