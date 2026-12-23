/**
 * WorkshopTable Component
 *
 * Every clinical safety workshop a safety file records (ADR 0019), on its
 * Workshops page. Turva does not host or record workshops: it keeps the day
 * each was held, the day the next is due by when one was given, who
 * recorded it and when.
 *
 * - **Newest recorded first.** The latest recorded entry is the one
 *   reminders go by, and it may not be the latest held: a workshop
 *   recorded late, after a newer one, still counts. So the top row says it
 *   is the one reminders go by, and the rows never re-sort.
 * - **The person who may record one** is offered **Record a workshop**, in
 *   the table's bar, or as a card when none is recorded yet. Anyone else
 *   who can read the file sees the list alone.
 * - **An entry is never changed.** A wrong one is put right by recording
 *   another, so both stay listed.
 *
 * @example
 * ```tsx
 * <WorkshopTable workshops={record.workshops} onRecord={record.can_record ? open : undefined} />
 * ```
 */

import { Stack } from "@mantine/core";

import ActionCard from "@/components/action-card";
import { ExtraButton } from "@/components/button";
import { IconCalendarPlus } from "@/components/icons/appIcons";
import type { Column } from "@/components/tables/DataTable";
import DataTableControlled from "@/components/tables/DataTableControlled";
import { BodyTextBold, BodyTextInline } from "@/components/typography";
import type { WorkshopEntry } from "@/lib/safety";

import { dayText } from "./workshopText";

/** The words that mark the entry reminders go by. */
export const COUNTS_FOR_REMINDERS = "Reminders go by this one";

/** One row: the entry, and whether it is the one that counts. */
interface WorkshopRow {
  entry: WorkshopEntry;
  counts: boolean;
  key: string;
}

const columns: Column<WorkshopRow>[] = [
  {
    header: "Held on",
    render: ({ entry, counts }) => (
      <Stack gap={0}>
        <BodyTextInline>{dayText(entry.held_on)}</BodyTextInline>
        {counts && <BodyTextBold>{COUNTS_FOR_REMINDERS}</BodyTextBold>}
      </Stack>
    ),
  },
  {
    header: "Next due by",
    render: ({ entry }) => (entry.next_due_by ? dayText(entry.next_due_by) : "None given"),
  },
  {
    header: "Recorded by",
    render: ({ entry }) => entry.recorded_by_name,
  },
  {
    header: "Recorded",
    render: ({ entry }) => (
      <time dateTime={entry.recorded_at}>
        {new Date(entry.recorded_at).toLocaleString("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      </time>
    ),
  },
];

export interface WorkshopTableProps {
  /** Every workshop recorded, oldest first, as the server sends them. */
  workshops: readonly WorkshopEntry[];
  /** Opens the form that records one. Given only to the person who may. */
  onRecord?: () => void;
}

export default function WorkshopTable({ workshops, onRecord }: WorkshopTableProps) {
  // Newest recorded first: the server sends them in the order recorded.
  const rows: WorkshopRow[] = workshops
    .map((entry, index) => ({ entry, counts: false, key: `${index}-${entry.recorded_at}` }))
    .reverse()
    .map((row, index) => ({ ...row, counts: index === 0 }));

  return (
    <DataTableControlled<WorkshopRow>
      data={rows}
      columns={columns}
      getRowKey={(row) => row.key}
      searchFields={({ entry }) => [
        dayText(entry.held_on),
        entry.next_due_by ? dayText(entry.next_due_by) : null,
        entry.recorded_by_name,
      ]}
      action={
        onRecord ? (
          <ExtraButton
            aria-label="Record a workshop"
            icon={<IconCalendarPlus />}
            onClick={onRecord}
          />
        ) : undefined
      }
      emptyAction={
        onRecord ? (
          <ActionCard
            icon={<IconCalendarPlus />}
            title="No workshop recorded yet"
            subtitle="Record the day each clinical safety workshop is held."
            buttonLabel="Record a workshop"
            onClick={onRecord}
          />
        ) : undefined
      }
      label="Workshops recorded in this safety file"
      emptyMessage="No workshop recorded yet."
    />
  );
}
