/**
 * AssignMitigationForm Component
 *
 * A mitigation's Delegation section (ADRs 0015 and 0016): a table of every
 * delegation of it, and, for a CSO on the file's team, a way to delegate it
 * to another member and to remove access. A member delegated a mitigation
 * reads only that mitigation; it gives no other access to the safety file
 * and no CSO authority.
 *
 * Most mitigations have one person working on them, but a large one may
 * have a small team, so the people are a table. Each row shows what the
 * person was asked to do and an Access badge.
 *
 * - **Delegating** opens a modal from the table's action, asking for the
 *   member and the delegation ask. A delegation that is saved closes the
 *   modal, and the page says so under its title. A failed delegation keeps
 *   the draft in the modal and says why.
 * - **Removing access** is rare, so it is in a menu at the end of the row,
 *   and asks for confirmation before anything is sent.
 * - **A removed delegation stays in the table**, badged "Removed", so the
 *   table shows who has or had access, for governance. Each person has
 *   one row, their latest delegation, so delegating to them again
 *   replaces the removed row.
 * - **Someone who has left**, or left and rejoined, is badged "Left
 *   organisation": the record still names them, but it gives no access.
 * - **A chosen member who stops being offered** stays chosen but cannot be
 *   sent, so a changed list never sends somebody else.
 *
 * - **Never delegated**, a CSO on the team sees an action card in the
 *   table's place, offering the first delegation. Anyone else sees the
 *   empty table. A mitigation whose only delegation was removed keeps its
 *   table, since the "Removed" row is the record of who had access.
 * - **With nobody else to offer**, either way in, the card's button or the
 *   table's icon button, opens a pop-up saying so rather than a form with
 *   nothing to choose. Both stay enabled: a disabled button cannot take
 *   keyboard focus, so it could not tell everyone why.
 *
 * @example
 * ```tsx
 * <AssignMitigationForm
 *   mitigation={data.mitigation}
 *   delegations={data.delegations}
 *   choices={data.member_choices}
 *   canGive={data.can_give}
 *   onGive={give}
 *   onRemoveAccess={removeAccess}
 * />
 * ```
 */

import { useEffect, useState } from "react";
import { Controller } from "react-hook-form";
import { Stack } from "@mantine/core";
import { PopUpModal } from "@/components/page-message";
import ActionCard from "@/components/action-card";
import { ActiveStatusBadge } from "@/components/badge";
import type { BadgeColour } from "@/components/badge/badgeColours";
import { ExtraButton } from "@/components/button";
import ButtonPair from "@/components/button/ButtonPair";
import { ConfirmModal } from "@/components/confirm-modal";
import EllipsisMenu from "@/components/ellipsis-menu/EllipsisMenu";
import SelectField from "@/components/form/SelectField";
import TextAreaField from "@/components/form/TextAreaField";
import { useFormContext } from "@/components/form/Form";
import type { FormSubmitResult } from "@/components/form/Form";
import { FormModal } from "@/components/form-modal";
import { IconUserPlus } from "@/components/icons/appIcons";
import { StatusLine } from "@/components/message-cards";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { ErrorMessage, Heading } from "@/components/typography";
import type {
  DelegationAccess,
  MemberChoice,
  Mitigation,
  MitigationDelegation,
} from "@/lib/safety";

/** What the delegation modal sends. */
export interface DelegationValues {
  membership_id: string;
  reason: string;
}

export interface AssignMitigationFormProps {
  /** The mitigation the page shows. */
  mitigation: Pick<Mitigation, "id" | "title">;
  /**
   * Each person's latest delegation of it, removed ones included, newest
   * first. The server leaves out an older one replaced by delegating again.
   */
  delegations: MitigationDelegation[];
  /** Who could be delegated it. */
  choices: MemberChoice[];
  /** Whether the reader is a CSO on the team, who may delegate it and remove access. */
  canGive: boolean;
  /**
   * Delegates it to the chosen membership, with the delegation ask recorded
   * as the reason, and says how it went. On success the modal closes, and
   * the page says it was delegated; a failure stays in the modal.
   */
  onGive: (membershipId: string, reason: string) => Promise<FormSubmitResult<DelegationValues>>;
  /**
   * Removes access, once confirmed. It settles when done, having said any
   * failure through `error`, and the confirmation then closes.
   */
  onRemoveAccess: (delegation: MitigationDelegation) => Promise<void>;
  /** Why the last removal failed. */
  error?: string | null;
}

type Choice = { value: string; label: string };

const UNAVAILABLE = "This member is no longer offered.";

const NOBODY =
  "Nobody else in the organisation can be delegated this mitigation. An administrator can invite someone to join the organisation.";

/** The Access badge's words for each state, whether it gives access, and its colour when not. */
const ACCESS: Record<
  DelegationAccess,
  { active: boolean; label: string; colour?: BadgeColour }
> = {
  active: { active: true, label: "Active" },
  removed: { active: false, label: "Removed" },
  left: { active: false, label: "Left organisation" },
  // Named a CSO, they reach the whole file: nothing went wrong.
  promoted: { active: false, label: "Promoted", colour: "neutral" },
};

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
            // The modal puts focus here as it opens. A searchable list
            // otherwise opens on focus, covering the rest of the form
            // before anyone has asked for it; it opens on a click or a key.
            openOnFocus={false}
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
  delegations,
  choices,
  canGive,
  onGive,
  onRemoveAccess,
  error = null,
}: AssignMitigationFormProps) {
  const [delegating, setDelegating] = useState(false);
  const [nobody, setNobody] = useState(false);
  const [removing, setRemoving] = useState<MitigationDelegation | null>(null);
  const offered = choices.map((item) => ({ value: item.membership_id, label: labelOf(item) }));

  // One handler for both ways in, so the card and the icon never differ.
  // The list is read with the page, the same one the form would offer.
  function delegate() {
    if (choices.length === 0) setNobody(true);
    else setDelegating(true);
  }

  const columns: Column<MitigationDelegation>[] = [
    { header: "Member", render: (row) => row.name, accessor: (row) => row.name },
    { header: "Email", render: (row) => row.email, accessor: (row) => row.email },
    { header: "Delegation ask", render: (row) => row.ask },
    {
      header: "Access",
      render: (row) => (
        <ActiveStatusBadge
          active={ACCESS[row.access].active}
          inactiveLabel={ACCESS[row.access].label}
          inactiveColour={ACCESS[row.access].colour}
        />
      ),
    },
  ];

  if (canGive) {
    // An empty heading marks the row's action, which a narrow card shows
    // in its corner. Only an active delegation has access left to remove.
    columns.push({
      header: "",
      render: (row) =>
        row.access !== "active" ? null : (
          <EllipsisMenu
            aria-label={`Actions for ${row.name}`}
            items={[
              {
                label: "Remove access",
                color: "var(--alert-color)",
                onClick: () => setRemoving(row),
              },
            ]}
          />
        ),
    });
  }

  return (
    <Stack gap="md">
      <Heading>Delegation</Heading>
      <DataTable<MitigationDelegation>
        data={delegations}
        columns={columns}
        getRowKey={(row) => row.id}
        emptyMessage="Not delegated yet."
        emptyAction={
          canGive ? (
            <ActionCard
              icon={<IconUserPlus />}
              title="Not delegated yet"
              subtitle="Delegate this mitigation to a member of the organisation."
              buttonLabel="Delegate to a member"
              onClick={delegate}
            />
          ) : undefined
        }
        label={`People working on ${mitigation.id}`}
        controls={
          canGive && (
            <ExtraButton
              aria-label="Delegate to a member"
              icon={<IconUserPlus />}
              onClick={delegate}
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
        <ConfirmModal
          opened={removing !== null}
          onClose={() => setRemoving(null)}
          onAccept={async () => {
            if (removing) await onRemoveAccess(removing);
          }}
          title={`Remove access to ${mitigation.id}?`}
          acceptLabel="Remove access"
          submittingLabel="Removing…"
          cancelLabel="Keep access"
          destructive
        >
          {removing?.name} will no longer be able to read {mitigation.id}. The delegation stays
          in this table, marked as removed.
        </ConfirmModal>
      )}
      {canGive && (
        <PopUpModal
          opened={nobody}
          onClose={() => setNobody(false)}
          withCloseButton={false}
          centered
          size="lg"
        >
          <Stack gap="md" py="md">
            {/*
              Mantine's modal title, so the dialog is named by it, drawn as
              a plain wrapper round our own heading, as FormModal does.
            */}
            <PopUpModal.Title renderRoot={(props) => <div {...props} />}>
              <Heading>{`Delegate ${mitigation.id}`}</Heading>
            </PopUpModal.Title>
            <StatusLine variant="info" title="Nobody to delegate to" description={NOBODY} />
            <ButtonPair acceptLabel="Close" onAccept={() => setNobody(false)} />
          </Stack>
        </PopUpModal>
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
          closeOnSuccess
        >
          <DelegationFields offered={offered} />
        </FormModal>
      )}
    </Stack>
  );
}
