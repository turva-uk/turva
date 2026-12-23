/**
 * SafetyCaseTable Component
 *
 * The safety files a person may open: each with its organisation, the
 * standard it is written against, whether it is public, and when it was
 * made. A file under a non-disclosure agreement says so beside its name. A public file from another organisation is listed too, so it can
 * be read and learnt from.
 *
 * A file whose team cannot be read is listed as unavailable, to current
 * CSOs in its organisation: its name, its organisation and an
 * "Unavailable" badge, with nothing else known about it. Its row cannot be
 * opened, so it has no pointer, no hover and no keyboard button.
 *
 * Turva's files have no status yet, so there is no status column. Quill's
 * draft, approved and accepted come from sign-off, which Turva's API does
 * not have; `SafetyStatusBadge` shows them, ahead of it.
 */

import { Group } from "@mantine/core";
import type { ReactElement, ReactNode } from "react";

import { type Column } from "@/components/tables/DataTable";
import DataTableControlled from "@/components/tables/DataTableControlled";
import { filterGroups, type FilterGroup } from "@/components/tables/filterGroups";
import AppTooltip from "@/components/tooltip/AppTooltip";
import { isUnavailable, type ListedSafetyFile, type SafetyFile } from "@/lib/safety";
import NdaBadge from "./NdaBadge";
import UnavailableBadge from "./UnavailableBadge";

/** What an unavailable file shows in a column nothing is known for. */
const NOT_KNOWN = "Not known";

function visibilityOf(file: ListedSafetyFile): string {
  if (isUnavailable(file)) return NOT_KNOWN;

  return file.visibility === "public" ? "Public" : "Private";
}

function standardOf(file: ListedSafetyFile): string {
  return isUnavailable(file) ? NOT_KNOWN : file.standard;
}

/** Filter by the standard a file is written against, and by who may read it. */
const FILTER_GROUPS: FilterGroup<ListedSafetyFile>[] = [
  { key: "standard", label: "Standard", valueOf: standardOf },
  {
    key: "visibility",
    label: "Visibility",
    valueOf: visibilityOf,
    values: ["Public", "Private"],
  },
];

const columns: Column<ListedSafetyFile>[] = [
  {
    header: "System",
    // A file under an NDA says so beside its name (ADR 0011), and so does
    // a file that is unavailable.
    render: (file) =>
      isUnavailable(file) ? (
        <Group gap="xs">
          {file.name}
          <UnavailableBadge />
        </Group>
      ) : file.under_nda ? (
        <Group gap="xs">
          {file.name}
          <NdaBadge />
        </Group>
      ) : (
        file.name
      ),
    accessor: (file) => file.name,
  },
  {
    header: "Organisation",
    render: (file) => file.organisation,
    accessor: (file) => file.organisation,
  },
  {
    header: "Standard",
    render: standardOf,
    accessor: standardOf,
  },
  {
    header: "Visibility",
    render: visibilityOf,
    accessor: visibilityOf,
  },
  {
    header: "Created",
    // created_at is an instant, not a YYYY-MM-DD safety-record calendar date.
    // It is shown in UTC, so every reader sees the same day; a date alone
    // needs no zone in its header.
    render: (file) =>
      isUnavailable(file) ? (
        NOT_KNOWN
      ) : (
        <AppTooltip label={file.created_at}>
          <time dateTime={file.created_at}>
            {new Date(file.created_at).toLocaleDateString("en-GB", {
              year: "numeric",
              month: "short",
              day: "numeric",
              timeZone: "UTC",
            })}
          </time>
        </AppTooltip>
      ),
    accessor: (file) => (isUnavailable(file) ? "" : file.created_at),
  },
];

export interface SafetyCaseTableProps {
  /**
   * The table's own action, such as an `ExtraButton` to add a file, shown
   * in the row with search and filter. See `DataTableControlled`.
   */
  action?: ReactNode;
  /**
   * Drawn in place of the table when there are no files at all, usually
   * an `ActionCard` that adds the first one. Pass it only to someone who
   * may add. See `DataTableControlled`.
   */
  emptyAction?: ReactElement;
  /** The files, in the order to show them, with any that are unavailable */
  cases: readonly ListedSafetyFile[];
  error?: string | null;
  loading?: boolean;
  /** Called when a file is chosen. An unavailable file cannot be chosen. */
  onSelect?: (file: SafetyFile) => void;
  /** The table's name for a screen reader, not shown on screen */
  label?: string;
  /** What to say when there are no files */
  emptyMessage?: string;
}

export default function SafetyCaseTable({
  action,
  emptyAction,
  cases,
  onSelect,
  error,
  loading,
  label,
  emptyMessage = "No safety files yet",
}: SafetyCaseTableProps) {
  const rows = [...cases];
  const filters = filterGroups(rows, FILTER_GROUPS);

  return (
    <DataTableControlled
      action={action}
      searchFields={(file) => [file.name, file.organisation, standardOf(file)]}
      {...filters}
      filterLabel="Filter safety files"
      filterAriaLabel="Filter safety files"
      data={rows}
      error={error}
      loading={loading}
      columns={columns}
      getRowKey={(file) => file.slug}
      onRowClick={
        onSelect
          ? (file) => {
              if (!isUnavailable(file)) onSelect(file);
            }
          : undefined
      }
      canOpenRow={(file) => !isUnavailable(file)}
      label={label}
      emptyMessage={emptyMessage}
      emptyAction={emptyAction}
    />
  );
}
