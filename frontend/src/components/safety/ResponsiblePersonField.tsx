/**
 * ResponsiblePersonField Component
 *
 * Who is responsible for a hazard or mitigation, chosen from the people
 * the file may name: its clinical safety team, as the server lists it
 * (#330). There is nothing to type an address into, so a misspelt address
 * cannot be saved. The server checks the choice again when the record is
 * saved, and refuses anybody who is not on the team by then.
 *
 * A record whose person has since left the team keeps them. The field
 * shows their address as recorded, marked "(no longer on the team)" in the
 * box itself, and offers the team to choose from. Saving without changing it keeps
 * them, so an edit to another field never clears a recorded judgement.
 *
 * The choices arrive as a prop, from `useResponsiblePeople` on the page.
 * While they load the field waits; if they fail to load, it says why and
 * offers nobody, rather than an empty list that looks like a team of
 * nobody (TH-001).
 *
 * @example
 * ```tsx
 * <ResponsiblePersonField
 *   choices={useResponsiblePeople(slug)}
 *   value={draft.owner}
 *   onChange={(email) => set("owner", email)}
 *   error={fieldErrors["owner"]}
 * />
 * ```
 */

import { memo } from "react";

import { SelectField } from "@/components/form";
import type { ResponsiblePerson } from "@/lib/safety";

import type { ResponsibleChoices } from "./useResponsiblePeople";

/** What choosing somebody does, and does not do. */
export const RECORDS_RESPONSIBILITY =
  "This records responsibility. It does not invite anyone or grant access.";

/** Follows the recorded address in the box, so the box alone shows they have left. */
export const LEFT_THE_TEAM = "(no longer on the team)";

/** Said when the file may name nobody, so nothing can be chosen. */
export const NOBODY_TO_NAME = "Nobody on this file can be named as responsible yet.";

export interface ResponsiblePersonFieldProps {
  /** The people the file may name, as far as they have loaded */
  choices: ResponsibleChoices;
  /** The address chosen, or recorded on the record opened */
  value: string;
  /** Receives the chosen person's address */
  onChange: (email: string) => void;
  /** Shows the recorded person without letting anyone change them */
  readOnly?: boolean;
  /** A message for this field, from the server or the form's own checks */
  error?: string;
}

/** "Anita Patel (a.patel@…)", or the address alone for an account with no name. */
function optionLabel(person: ResponsiblePerson): string {
  return person.name ? `${person.name} (${person.email})` : person.email;
}

function ResponsiblePersonField({
  choices,
  value,
  onChange,
  readOnly = false,
  error,
}: ResponsiblePersonFieldProps) {
  const people = choices.state === "ready" ? choices.people : [];
  const recorded = value.trim();
  // Addresses are matched ignoring case, as the server matches them.
  const match = people.find((person) => person.email.toLowerCase() === recorded.toLowerCase());
  const offTeam = choices.state === "ready" && recorded !== "" && match === undefined;

  // A recorded person who is not on the list is kept as an option, so the
  // field still shows who the record names. Once the team has loaded, the
  // option itself says they have left; until then nobody knows.
  const kept = offTeam ? `${value} ${LEFT_THE_TEAM}` : value;
  const data = [
    ...(recorded && match === undefined ? [{ value, label: kept }] : []),
    ...people.map((person) => ({ value: person.email, label: optionLabel(person) })),
  ];

  const message =
    error ??
    (choices.state === "failed"
      ? choices.message
      : choices.state === "ready" && people.length === 0
        ? NOBODY_TO_NAME
        : undefined);

  return (
    <SelectField
      label="Responsible person"
      required
      searchable
      readOnly={readOnly}
      aria-readonly={readOnly}
      disabled={!readOnly && choices.state !== "ready"}
      placeholder={
        choices.state === "loading" ? "Loading the clinical safety team" : "Choose a person"
      }
      nothingFoundMessage="Nobody on the clinical safety team matches"
      description={RECORDS_RESPONSIBILITY}
      data={data}
      value={match?.email ?? (recorded ? value : null)}
      allowDeselect={false}
      onChange={(next) => {
        if (next) onChange(next);
      }}
      error={message}
    />
  );
}

/**
 * Drawn again only when its own props change. Mantine's searchable select
 * is slow to draw, and the form around it draws on every keystroke, so the
 * form hands it a stable `onChange`.
 */
export default memo(ResponsiblePersonField);
