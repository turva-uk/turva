/**
 * AuditTrailTable Component
 *
 * A safety file's audit trail: each commit with its short reference, what
 * it changed, who made it and when. Every change to a safety file is a
 * commit attributed to the person who made it, so this is the record a
 * regulator or a court would examine.
 *
 * The safety file, hazard and mitigation pages each show one. It is a
 * record, so its bar has search, a filter by the person who made each
 * change and sortable headings, but never an add button.
 *
 * @example
 * ```tsx
 * <AuditTrailTable history={detail.history} label="Change history" />
 * ```
 */

import { Stack } from "@mantine/core";

import type { Column } from "@/components/tables/DataTable";
import DataTableControlled from "@/components/tables/DataTableControlled";
import { filterGroups, type FilterGroup } from "@/components/tables/filterGroups";
import { BodyText, BodyTextInline } from "@/components/typography";
import type { Commit } from "@/lib/safety";

const columns: Column<Commit>[] = [
  {
    header: "Commit",
    render: (commit) => commit.short_sha,
    accessor: (commit) => commit.short_sha,
    width: "8rem",
  },
  {
    header: "Change",
    render: (commit) => commit.subject,
    accessor: (commit) => commit.subject,
  },
  {
    header: "By",
    render: (commit) => (
      <Stack gap={0}>
        <BodyTextInline>{commit.author_name}</BodyTextInline>
        <BodyTextInline c="dimmed">{commit.author_email}</BodyTextInline>
      </Stack>
    ),
    accessor: (commit) => commit.author_name,
  },
  {
    header: "When",
    render: (commit) => (
      <time dateTime={commit.committed_at}>
        {new Date(commit.committed_at).toLocaleString("en-GB", {
          dateStyle: "medium",
          timeStyle: "short",
        })}
      </time>
    ),
    accessor: (commit) => commit.committed_at,
  },
];

const FILTER_GROUPS: FilterGroup<Commit>[] = [
  { key: "author", label: "Changed by", valueOf: (commit) => commit.author_name },
];

export interface AuditTrailTableProps {
  /** The commits, newest first, as the server sends them */
  history: readonly Commit[];
  /** The table's name for a screen reader, not shown on screen */
  label: string;
  /** Maximum history supplied by the API, not the table's result/page size. */
  limit?: number;
}

export default function AuditTrailTable({ history, label, limit = 50 }: AuditTrailTableProps) {
  const rows = [...history];

  return (
    <Stack gap="sm">
      <BodyText>
        Showing up to {limit} most recent changes. Search and filters apply only to these
        changes; earlier changes remain in the repository.
      </BodyText>
      <DataTableControlled<Commit>
        data={rows}
        {...filterGroups(rows, FILTER_GROUPS)}
        filterLabel="Filter changes"
        filterAriaLabel="Filter changes by who made them"
        searchFields={(commit) => [
          commit.short_sha,
          commit.subject,
          commit.author_name,
          commit.author_email,
        ]}
        columns={columns}
        getRowKey={(commit) => commit.short_sha}
        label={label}
        emptyMessage="No changes recorded yet."
      />
    </Stack>
  );
}
