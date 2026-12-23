/**
 * The words the workshop card says (ADR 0018), apart from the card so they
 * can be tested on their own.
 */

import type { WorkshopRecord } from "@/lib/safety";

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
