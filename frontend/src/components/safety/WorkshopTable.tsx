/**
 * WorkshopTable Component
 *
 * Every clinical safety workshop a safety file records (ADR 0019), on its
 * Workshops page: the day each was held, its title and attendees when
 * given, and the day the next is due by when one was given. Its minutes,
 * and who recorded it and when, are on its own page.
 *
 * - **Newest held first**, and of two held the same day, the one recorded
 *   later first. Reminders still go by the latest recorded entry, which
 *   may sit lower down: a workshop recorded late, after a newer one, still
 *   counts.
 * - **The person who may record one** is offered **Record a workshop**, in
 *   the table's bar, or as a card when none is recorded yet. Anyone else
 *   who can read the file sees the list alone.
 * - **A row opens the workshop's own page**, with its attendees and minutes,
 *   by click or from the keyboard.
 * - **An entry is never changed.** A wrong one is put right by recording
 *   another, so both stay listed.
 *
 * @example
 * ```tsx
 * <WorkshopTable
 *   workshops={record.workshops}
 *   onOpen={(number) => navigate(`${path}/workshops/${number}`)}
 *   onRecord={record.can_record ? open : undefined}
 * />
 * ```
 */

import ActionCard from "@/components/action-card";
import { ExtraButton } from "@/components/button";
import { IconCalendarPlus } from "@/components/icons/appIcons";
import type { Column } from "@/components/tables/DataTable";
import DataTableControlled from "@/components/tables/DataTableControlled";
import type { WorkshopEntry } from "@/lib/safety";

import { dayText } from "./workshopText";

/** One row: the entry, keyed by its number. */
interface WorkshopRow {
  entry: WorkshopEntry;
  key: string;
}

const columns: Column<WorkshopRow>[] = [
  {
    // Plain text, and always given, so the table makes it the keyboard way
    // into the row.
    header: "Held on",
    render: ({ entry }) => dayText(entry.held_on),
  },
  {
    header: "Title",
    // A "-" when none was given, as an empty cell is shown.
    render: ({ entry }) => entry.title ?? "-",
  },
  {
    header: "Attendees",
    render: ({ entry }) => entry.attendees.join(", ") || "-",
    // The widest column, since it may hold several names.
    width: "40%",
  },
  {
    header: "Next due by",
    render: ({ entry }) => (entry.next_due_by ? dayText(entry.next_due_by) : "-"),
  },
];

export interface WorkshopTableProps {
  /** Every workshop recorded, oldest first, as the server sends them. */
  workshops: readonly WorkshopEntry[];
  /** Opens one workshop's page, by its number. */
  onOpen: (number: number) => void;
  /** Opens the form that records one. Given only to the person who may. */
  onRecord?: () => void;
}

/**
 * Newest held first. Days are YYYY-MM-DD, so they compare as text. Two held
 * the same day keep the order recorded, the later one first.
 */
function newestHeldFirst(a: WorkshopEntry, b: WorkshopEntry): number {
  if (a.held_on !== b.held_on) return a.held_on < b.held_on ? 1 : -1;

  return b.number - a.number;
}

export default function WorkshopTable({ workshops, onOpen, onRecord }: WorkshopTableProps) {
  const rows: WorkshopRow[] = [...workshops]
    .sort(newestHeldFirst)
    .map((entry) => ({ entry, key: String(entry.number) }));

  return (
    <DataTableControlled<WorkshopRow>
      data={rows}
      columns={columns}
      getRowKey={(row) => row.key}
      onRowClick={({ entry }) => onOpen(entry.number)}
      searchFields={({ entry }) => [
        dayText(entry.held_on),
        entry.title,
        ...entry.attendees,
        entry.next_due_by ? dayText(entry.next_due_by) : null,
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
