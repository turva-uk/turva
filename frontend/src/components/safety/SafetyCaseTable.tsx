/**
 * SafetyCaseTable Component
 *
 * The safety files a person may open: each with its organisation, the
 * standard it is written against, whether it is public, and when it was
 * made. A file under a non-disclosure agreement says so beside its name. A public file from another organisation is listed too, so it can
 * be read and learnt from.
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
import type { SafetyFile } from "@/lib/safety";
import NdaBadge from "./NdaBadge";

function visibilityOf(file: SafetyFile): string {
  return file.visibility === "public" ? "Public" : "Private";
}

/** Filter by the standard a file is written against, and by who may read it. */
const FILTER_GROUPS: FilterGroup<SafetyFile>[] = [
  { key: "standard", label: "Standard", valueOf: (file) => file.standard },
  {
    key: "visibility",
    label: "Visibility",
    valueOf: visibilityOf,
    values: ["Public", "Private"],
  },
];

const columns: Column<SafetyFile>[] = [
  {
    header: "System",
    // A file under an NDA says so beside its name (ADR 0011).
    render: (file) =>
      file.under_nda ? (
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
    render: (file) => file.standard,
    accessor: (file) => file.standard,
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
    render: (file) => (
      <time dateTime={file.created_at} title={file.created_at}>
        {new Date(file.created_at).toLocaleDateString("en-GB", {
          year: "numeric",
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        })}
      </time>
    ),
    accessor: (file) => file.created_at,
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
  /** The files, in the order to show them */
  cases: readonly SafetyFile[];
  error?: string | null;
  loading?: boolean;
  /** Called when a file is chosen */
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
      searchFields={(file) => [file.name, file.organisation, file.standard]}
      {...filters}
      filterLabel="Filter safety files"
      filterAriaLabel="Filter safety files"
      data={rows}
      error={error}
      loading={loading}
      columns={columns}
      getRowKey={(file) => file.slug}
      onRowClick={onSelect}
      label={label}
      emptyMessage={emptyMessage}
      emptyAction={emptyAction}
    />
  );
}
