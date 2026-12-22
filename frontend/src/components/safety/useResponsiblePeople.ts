/**
 * The people a file's hazards and mitigations may name as responsible.
 *
 * A page calls this and hands the result to `HazardForm` or
 * `MitigationForm`, which pass it to `ResponsiblePersonField`. The forms
 * take it as a prop, as every safety component takes its data, so stories
 * and tests give the choices they need.
 *
 * The list is the file's clinical safety team, as the server reads it
 * (#330). A failure to load it is reported, never shown as an empty list:
 * an empty list would look like a team of nobody (TH-001).
 */

import { useMemo } from "react";

import { useApiResource } from "@/api/useApiResource";
import {
  isResponsiblePeople,
  responsiblePeoplePath,
  type ResponsiblePerson,
} from "@/lib/safety";

/** The choices for the responsible person, as far as they have loaded. */
export type ResponsibleChoices =
  | { state: "loading" }
  | { state: "failed"; message: string }
  | { state: "ready"; people: readonly ResponsiblePerson[] };

/** Said when the list arrives in a shape Turva cannot read. */
export const UNREADABLE_PEOPLE =
  "Turva could not read the list of people this file may name. Reload the page to try again.";

export function useResponsiblePeople(slug: string): ResponsibleChoices {
  const { data, error, loading } = useApiResource<unknown>(responsiblePeoplePath(slug));

  // The same object until the list changes, so the field is not drawn
  // again on every keystroke elsewhere in the form.
  return useMemo(() => choicesFrom(data, error, loading), [data, error, loading]);
}

/** The choices one load of the list gives. */
function choicesFrom(
  data: unknown,
  error: string | null,
  loading: boolean,
): ResponsibleChoices {
  if (loading) return { state: "loading" };
  if (error !== null) return { state: "failed", message: error };
  if (!isResponsiblePeople(data)) return { state: "failed", message: UNREADABLE_PEOPLE };

  return { state: "ready", people: data.people };
}
