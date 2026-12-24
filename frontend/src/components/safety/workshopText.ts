/**
 * The words the workshop components say (ADR 0019), apart from them so they
 * can be tested on their own.
 */

import type { WorkshopEntry, WorkshopRecord } from "@/lib/safety";

/**
 * The attendee choice that asks for other names. A name is on one line, so
 * no member's name can be this.
 */
export const OTHER_ATTENDEES = "\nother";

/** The names typed for Other: split at commas, trimmed, the empty ones left out. */
export function otherAttendees(typed: string): string[] {
  return typed
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

/** Who attended: the members chosen, then the names typed for Other, each once. */
export function attendeeList(chosen: string[], typed: string): string[] {
  const members = chosen.filter((name) => name !== OTHER_ATTENDEES);
  const others = chosen.includes(OTHER_ATTENDEES) ? otherAttendees(typed) : [];

  return [...new Set([...members, ...others])];
}

/** What a workshop is called: its title, or the day it was held when it has none. */
export function workshopName(workshop: Pick<WorkshopEntry, "title" | "held_on">): string {
  return workshop.title ?? `Workshop held on ${dayText(workshop.held_on)}`;
}

/** "21 December 2026", from a YYYY-MM-DD day, read as a day and never shifted by a time zone. */
export function dayText(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** What the card says about the workshops recorded. */
export function workshopSummary(record: Pick<WorkshopRecord, "latest">): string {
  const latest = record.latest;
  if (!latest) return "No workshop recorded yet.";

  const held = `Last workshop held on ${dayText(latest.held_on)}.`;

  return latest.next_due_by ? `${held} Next due by ${dayText(latest.next_due_by)}.` : held;
}
