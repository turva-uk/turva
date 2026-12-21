/**
 * AssignMitigationForm Component
 *
 * A mitigation's Delegation section (ADR 0015): a table of the members of
 * the file's organisation working on it, and, for a CSO on the file's team,
 * a way to delegate it to another member and to take it back. A member
 * delegated a mitigation reads only that mitigation; it gives no other
 * access to the safety file and no CSO authority.
 *
 * Most mitigations have one person working on them, but a large one may
 * have a small team, so the people are a table.
 *
 * - **Delegating** opens a modal from the table's action, asking for the
 *   member and the delegation ask. A failed delegation keeps the draft in
 *   the modal and says why.
 * - **Taking back** is a button on each person's row.
 * - **A member who has left**, or left and rejoined, is still listed,
 *   because the record names them, but is marked as having no access.
 * - **A chosen member who stops being offered** stays chosen but cannot be
 *   sent, so a changed list never sends somebody else.
 *
 * With nobody working on it, the table says so and keeps its action. An
 * action card in its place waits for the table's `emptyAction` (#365).
 *
 * @example
 * ```tsx
 * <AssignMitigationForm
 *   mitigation={data.mitigation}
 *   members={data.members}
 *   choices={data.member_choices}
 *   canGive={data.can_give}
 *   onGive={give}
 *   onTakeBack={takeBack}
 * />
 * ```
 */

import { useEffect, useState } from "react";
import { Controller } from "react-hook-form";
import { Stack } from "@mantine/core";
import { ExtraButton, SecondaryButton } from "@/components/button";
import SelectField from "@/components/form/SelectField";
import TextAreaField from "@/components/form/TextAreaField";
import { useFormContext } from "@/components/form/Form";
import type { FormSubmitResult } from "@/components/form/Form";
import { FormModal } from "@/components/form-modal";
import { IconUserPlus } from "@/components/icons/appIcons";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { ErrorMessage, Heading } from "@/components/typography";
import type { MemberChoice, Mitigation, MitigationMember } from "@/lib/safety";

/** What the delegation modal sends. */
export interface DelegationValues {
  membership_id: string;
  reason: string;
}

export interface AssignMitigationFormProps {
  /** The mitigation the page shows. */
  mitigation: Pick<Mitigation, "id" | "title">;
  /** The members working on it. */
  members: MitigationMember[];
  /** Who could be delegated it. */
  choices: MemberChoice[];
  /** Whether the reader is a CSO on the team, who may delegate it and take it back. */
  canGive: boolean;
  /**
   * Delegates it to the chosen membership, with the delegation ask recorded
   * as the reason, and says how it went. The modal shows the result.
   */
  onGive: (membershipId: string, reason: string) => Promise<FormSubmitResult<DelegationValues>>;
  /** Called with the membership to take it back from. */
  onTakeBack: (membershipId: string) => void;
  /** A take back is under way. */
  saving?: boolean;
  /** Why the last take back failed. */
  error?: string | null;
}

type Choice = { value: string; label: string };

const UNAVAILABLE = "This member is no longer offered.";

/** "Sam Rivers, sam@example.org": a name alone cannot tell two people apart. */
function labelOf(person: { name: string; email: string }): string {
  return person.name === person.email ? person.email : `${person.name}, ${person.email}`;
}

function DelegationFields({ offered }: { offered: Choice[] }) {
  const { methods } = useFormContext<DelegationValues>();
  const { errors } = methods.formState;
  // Remembered as chosen, so a member who stops being offered stays shown
  // and is refused, rather than the choice quietly becoming somebody else.
  const [chosen, setChosen] = useState<Choice | null>(null);
  const missing =
    !!chosen &&
    !offered.some((item) => item.value === chosen.value && item.label === chosen.label);

  // The list changes only when the page reads the mitigation again. Marking
  // the field wrong then keeps the send button unavailable until another
  // member is chosen.
  useEffect(() => {
    if (missing) methods.setError("membership_id", { type: "validate", message: UNAVAILABLE });
  }, [missing, methods]);

  return (
    <Stack gap="md">
      <Controller
        control={methods.control}
        name="membership_id"
        rules={{
          required: "Choose a member.",
          // Checked again on send, against the person as they were chosen.
          validate: (value) =>
            offered.some(
              (item) => item.value === value && (!chosen || item.label === chosen.label),
            ) || UNAVAILABLE,
        }}
        render={({ field }) => (
          <SelectField
            label="Member"
            required
            data-autofocus
            placeholder={
              offered.length ? "Choose a member of the organisation" : "Nobody else to offer"
            }
            data={
              missing && chosen
                ? [
                    ...offered.filter((item) => item.value !== chosen.value),
                    { ...chosen, disabled: true },
                  ]
                : offered
            }
            value={field.value || null}
            onChange={(value) => {
              const choice = offered.find((item) => item.value === value) ?? null;
              setChosen(choice);
              field.onChange(choice?.value ?? "");
            }}
            onBlur={field.onBlur}
            searchable
            error={missing ? UNAVAILABLE : errors.membership_id?.message}
          />
        )}
      />
      <TextAreaField
        label="Delegation ask"
        required
        {...methods.register("reason", {
          validate: (value) => value.trim().length > 0 || "Write the delegation ask.",
        })}
        error={errors.reason?.message}
      />
    </Stack>
  );
}

export default function AssignMitigationForm({
  mitigation,
  members,
  choices,
  canGive,
  onGive,
  onTakeBack,
  saving = false,
  error = null,
}: AssignMitigationFormProps) {
  const [delegating, setDelegating] = useState(false);
  const offered = choices.map((item) => ({ value: item.membership_id, label: labelOf(item) }));
  const columns: Column<MitigationMember>[] = [
    { header: "Member", render: (person) => person.name, accessor: (person) => person.name },
    { header: "Email", render: (person) => person.email, accessor: (person) => person.email },
    {
      header: "Access",
      render: (person) => (person.current ? "Working on it" : "No access: no longer a member"),
    },
  ];

  if (canGive) {
    columns.push({
      header: "Action",
      render: (person) => (
        <SecondaryButton
          onClick={() => onTakeBack(person.membership_id)}
          disabled={saving}
          aria-label={`Take back from ${person.name}`}
        >
          Take back
        </SecondaryButton>
      ),
    });
  }

  return (
    <Stack gap="md">
      <Heading>Delegation</Heading>
      <DataTable<MitigationMember>
        data={members}
        columns={columns}
        getRowKey={(person) => person.membership_id}
        emptyMessage="Not delegated yet."
        label={`People working on ${mitigation.id}`}
        controls={
          canGive && (
            <ExtraButton
              aria-label="Delegate to a member"
              icon={<IconUserPlus />}
              onClick={() => setDelegating(true)}
            />
          )
        }
      />
      {error && (
        <div role="alert">
          <ErrorMessage>{error}</ErrorMessage>
        </div>
      )}
      {canGive && (
        <FormModal<DelegationValues>
          opened={delegating}
          onClose={() => setDelegating(false)}
          title={`Delegate ${mitigation.id}`}
          defaultValues={{ membership_id: "", reason: "" }}
          onSubmit={(values) => onGive(values.membership_id, values.reason.trim())}
          submitLabel="Delegate"
          submittingLabel="Delegating…"
        >
          <DelegationFields offered={offered} />
        </FormModal>
      )}
    </Stack>
  );
}
