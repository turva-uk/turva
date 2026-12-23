import { Box, Stack } from "@mantine/core";
import { useState } from "react";
import { useNavigate } from "react-router";

import { api } from "../api/client";
import { isMemberOrganisation, type OrganisationSummary } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { useSession } from "../auth/useSession";
import { OrganisationStatusBadge } from "../components/badge";
import { ExtraButton } from "../components/button";
import { EMAIL_PATTERN, EmailField, TextField } from "../components/form";
import { FormModal } from "../components/form-modal";
import { useFormContext } from "../components/form/Form";
import { IconBuildingPlus } from "../components/icons/appIcons";
import type { FormSubmitResult } from "../components/form/Form";
import { useReplaceableMessage } from "../components/page-message";
import { DataTableControlled, filterGroups, type FilterGroup } from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { BodyText, PageHeader } from "../components/typography";
import { apiFailure } from "../lib/forms";

interface AddValues {
  name: string;
  administrator_email: string;
}

/** What the server answers once an organisation is added. */
interface Added {
  id: string;
  name: string;
  administrator_email: string;
  invitation_sent: boolean;
}

/** The form's fields, so a refusal the server gives for one is shown beside it. */
const ADD_FIELDS = ["name", "administrator_email"] as const;

/** What somebody is in an organisation: an administrator, a member, or the operator who added it. */
function roleOf(organisation: OrganisationSummary): string {
  if (!isMemberOrganisation(organisation)) return "Operator";

  return organisation.membership.is_administrator ? "Organisation administrator" : "Member";
}

/** Where somebody's CSO appointment stands in an organisation. */
function appointmentOf(organisation: OrganisationSummary): string {
  if (!isMemberOrganisation(organisation)) return "No CSO appointment";
  if (organisation.membership.eligible_cso) return "Appointed CSO";
  if (organisation.membership.is_cso) return "CSO appointment needs review";

  return "No CSO appointment";
}

/** Whether its first administrator has joined, in words. */
function statusOf(organisation: OrganisationSummary): string {
  return organisation.activated ? "Active" : "Not activated";
}

const ROLE_FILTER: FilterGroup<OrganisationSummary> = {
  key: "role",
  label: "Your role",
  valueOf: roleOf,
  values: ["Organisation administrator", "Member"],
};

/** The operator's filters, which also tell apart organisations not activated yet. */
const OPERATOR_FILTERS: FilterGroup<OrganisationSummary>[] = [
  { ...ROLE_FILTER, values: ["Organisation administrator", "Member", "Operator"] },
  {
    key: "status",
    label: "Status",
    valueOf: statusOf,
    values: ["Active", "Not activated"],
  },
];

const COLUMNS: Column<OrganisationSummary>[] = [
  {
    header: "Organisation",
    // The whole row opens the organisation, as every table's rows do.
    render: (organisation) => organisation.name,
    accessor: (organisation) => organisation.name,
  },
  {
    header: "Your role",
    render: roleOf,
    accessor: roleOf,
  },
  {
    header: "CSO appointment",
    render: appointmentOf,
    accessor: appointmentOf,
  },
];

/** The operator's column: a badge saying whether each organisation is activated. */
const STATUS_COLUMN: Column<OrganisationSummary> = {
  header: "Status",
  render: (organisation) => <OrganisationStatusBadge activated={organisation.activated} />,
  accessor: statusOf,
};

export function OrganisationsPage() {
  const { data, error, refresh } = useApiResource<OrganisationSummary[]>("/organisations/");
  const { user } = useSession();
  const navigate = useNavigate();
  // Only the operator is sent organisations not activated yet, and only the
  // operator sees whether each is. Anyone else's table is as it always was.
  const operator = Boolean(user?.can_add_organisations);
  const organisations = operator ? (data ?? []) : (data ?? []).filter(isMemberOrganisation);

  return (
    <Box>
      <Stack>
        <PageHeader title="Your organisations" />
        <BodyText>
          These are your organisation memberships on this Turva installation. Your account and
          memberships on other Turva services are separate.
        </BodyText>
        <BodyText>
          Membership, administration and CSO appointment are separate from access to a safety
          file. Federation and practice files are not shared automatically.
        </BodyText>

        <DataTableControlled<OrganisationSummary>
          data={organisations}
          {...filterGroups(organisations, operator ? OPERATOR_FILTERS : [ROLE_FILTER])}
          filterLabel="Filter organisations"
          filterAriaLabel="Filter organisations"
          // Only the operator adds organisations; the server refuses anyone else.
          action={operator ? <AddOrganisation onAdded={refresh} /> : undefined}
          searchFields={(organisation) => [organisation.name, organisation.id]}
          columns={operator ? [...COLUMNS, STATUS_COLUMN] : COLUMNS}
          getRowKey={(organisation) => organisation.id}
          onRowClick={(organisation) => void navigate(`/organisations/${organisation.id}`)}
          loading={!data && !error}
          error={error ? `Could not load your organisations. ${error}` : null}
          emptyMessage="You have no active organisation memberships. Accept an invitation from an organisation administrator, or ask the operator to add your organisation."
        />

        <BodyText c="dimmed">
          An appointment records an organisation&apos;s decision, not Turva verifying
          professional registration or competence.
        </BodyText>
      </Stack>
    </Box>
  );
}

/**
 * The operator's Add organisation icon, above the table, and its pop-up, which adds an
 * organisation and invites its first administrator. A full success closes
 * the pop-up and says so below the page's title; an invitation that could
 * not be sent is said in the pop-up, so it is not missed.
 */
function AddOrganisation({ onAdded }: { onAdded: () => void }) {
  const [opened, setOpened] = useState(false);
  const showAdded = useReplaceableMessage();

  async function add(values: AddValues): Promise<FormSubmitResult<AddValues>> {
    showAdded(null);

    try {
      const result = await api.post<Added>("/organisations/", values);
      onAdded();

      if (result.invitation_sent) {
        showAdded({
          variant: "success",
          title: "Organisation added",
          description: `${result.name} was added and an invitation was sent to ${result.administrator_email}. It is activated when they accept.`,
        });

        return { state: "success", message: { title: "Organisation added" } };
      }

      return {
        state: "partial_success",
        message: {
          title: "Organisation added, invitation not sent",
          description: `${result.name} was added, but the invitation email could not be sent. Send it again from the organisation's page.`,
        },
      };
    } catch (error) {
      return apiFailure<AddValues>(error, "Could not add the organisation", ADD_FIELDS);
    }
  }

  return (
    <>
      <ExtraButton
        aria-label="Add organisation"
        icon={<IconBuildingPlus />}
        onClick={() => setOpened(true)}
      />
      <FormModal<AddValues>
        opened={opened}
        onClose={() => setOpened(false)}
        title="Add organisation"
        intro="Add an organisation and invite its first administrator. It is activated when they accept. They can then invite members and appoint CSOs."
        defaultValues={{ name: "", administrator_email: "" }}
        onSubmit={add}
        submitLabel="Add organisation"
        submittingLabel="Adding…"
        closeOnSuccess
      >
        <AddFields />
      </FormModal>
    </>
  );
}

function AddFields() {
  const { methods } = useFormContext<AddValues>();
  const { errors } = methods.formState;

  return (
    <>
      <TextField
        label="Organisation name"
        required
        data-autofocus
        {...methods.register("name", {
          required: "Enter the organisation's name",
          validate: (value) => value.trim() !== "" || "Enter the organisation's name",
        })}
        error={errors.name?.message}
      />
      <EmailField
        label="Administrator's email"
        required
        {...methods.register("administrator_email", {
          required: "Enter the email address of its first administrator",
          pattern: EMAIL_PATTERN,
        })}
        error={errors.administrator_email?.message}
      />
    </>
  );
}
