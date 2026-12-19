/**
 * AssignMitigationForm Component
 *
 * The members working on one mitigation, and a CSO's way to give it to
 * another member of the file's organisation (ADR 0015). A member given a
 * mitigation reads only that mitigation; it gives no other access to the
 * safety file and no CSO authority.
 *
 * Each member listed can be taken off the mitigation. A member whose
 * membership has ended, or who left and rejoined, is still listed, because
 * the record names them, but is marked as having no access.
 *
 * A selected member who stops being offered, because they were given it
 * elsewhere or left, stays selected but cannot be given it, so a changed
 * list never sends somebody else.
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

import { useState, type FormEvent } from "react";
import { Group, Stack } from "@mantine/core";
import BaseCard from "@/components/base-card/BaseCard";
import { GuidanceNote } from "@/components/message-cards";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import { ButtonPair } from "@/components/button";
import SecondaryButton from "@/components/button/SecondaryButton";
import SelectField from "@/components/form/SelectField";
import TextAreaField from "@/components/form/TextAreaField";
import { BodyText, ErrorMessage, FieldDescription, Heading } from "@/components/typography";
import type { MemberChoice, Mitigation, MitigationMember } from "@/lib/safety";

export interface AssignMitigationFormProps {
  /** The mitigation the page shows. */
  mitigation: Pick<Mitigation, "id" | "title">;
  /** The members working on it. */
  members: MitigationMember[];
  /** Who could be given it. */
  choices: MemberChoice[];
  /** Whether the reader is a CSO on the team, who may give it and take it back. */
  canGive: boolean;
  /** Called with the chosen membership and the reason. */
  onGive: (membershipId: string, reason: string) => void;
  /** Called with the membership to take it back from. */
  onTakeBack: (membershipId: string) => void;
  saving?: boolean;
  error?: string | null;
}

type Choice = { value: string; label: string };

/** "Sam Rivers, sam@example.org": a name alone cannot tell two people apart. */
function labelOf(person: { name: string; email: string }): string {
  return person.name === person.email ? person.email : `${person.name}, ${person.email}`;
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
  const [member, setMember] = useState<Choice | null>(null);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const offered = choices.map((item) => ({ value: item.membership_id, label: labelOf(item) }));
  const missing =
    !!member &&
    !offered.some((item) => item.value === member.value && item.label === member.label);
  const ready = !!member && !missing && reason.trim().length > 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (saving || !ready || !member) return;

    onGive(member.value, reason.trim());
  }

  return (
    <BaseCard>
      <Stack gap="md">
        <Heading>
          {members.length > 1 ? "Members working on it" : "Member working on it"}
        </Heading>
        {members.length === 0 && <BodyText>Nobody has been given this mitigation.</BodyText>}
        {members.map((person) => (
          <Group key={person.membership_id} justify="space-between" wrap="wrap" gap="sm">
            <BodyText>
              {labelOf(person)}
              {!person.current && ". No longer a member, so this gives no access"}
            </BodyText>
            {canGive && (
              <Group justify="flex-end">
                <SecondaryButton
                  onClick={() => onTakeBack(person.membership_id)}
                  disabled={saving}
                  aria-label={`Take back from ${person.name}`}
                >
                  Take back
                </SecondaryButton>
              </Group>
            )}
          </Group>
        ))}

        {canGive && (
          <form aria-label={`Give ${mitigation.id} to a member`} onSubmit={submit}>
            <Stack gap="md">
              <Heading>Give it to a member</Heading>
              <FieldDescription>
                The member reads only {mitigation.id}. It gives them nothing else in this safety
                file, and no CSO authority.
              </FieldDescription>
              {missing && (
                <GuidanceNote
                  icon={<IconAlertTriangle />}
                  colour="warning"
                  title="Selected member unavailable"
                  description="The member you chose is no longer offered. Your choice is kept; choose another member or clear it."
                  role="alert"
                />
              )}
              <SelectField
                label="Member"
                placeholder={
                  offered.length
                    ? "Choose a member of the organisation"
                    : "Nobody else to offer"
                }
                data={
                  missing && member
                    ? [
                        ...offered.filter((item) => item.value !== member.value),
                        { ...member, disabled: true },
                      ]
                    : offered
                }
                value={member?.value ?? null}
                onChange={(value) => {
                  if (!saving) setMember(offered.find((item) => item.value === value) ?? null);
                }}
                searchable
                readOnly={saving}
                error={
                  missing
                    ? "This member is no longer offered."
                    : tried && !member
                      ? "Choose a member."
                      : undefined
                }
              />
              <TextAreaField
                label="Reason"
                description="Recorded with the clinical safety team."
                value={reason}
                onChange={(event) => setReason(event.currentTarget.value)}
                readOnly={saving}
                error={tried && !reason.trim() ? "Give a reason." : undefined}
              />
              {error && (
                <div role="alert">
                  <ErrorMessage>{error}</ErrorMessage>
                </div>
              )}
              <ButtonPair
                acceptLabel="Give mitigation"
                acceptType="submit"
                acceptDisabled={saving || missing}
                acceptLoading={saving}
                cancelLabel="Clear"
                onCancel={() => {
                  if (saving) return;
                  setMember(null);
                  setReason("");
                  setTried(false);
                }}
                cancelDisabled={saving}
              />
            </Stack>
          </form>
        )}
        {!canGive && error && (
          <div role="alert">
            <ErrorMessage>{error}</ErrorMessage>
          </div>
        )}
      </Stack>
    </BaseCard>
  );
}
