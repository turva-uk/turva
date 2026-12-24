/**
 * DataTableControlled Component
 *
 * A higher-level wrapper around DataTable that integrates search and filter
 * controls. Provides SearchProvider context, SearchField, and optional
 * FilterSelect as built-in controls so pages don't need to wire state manually.
 *
 * The filter button shows only when the page gives options to filter by
 * and a predicate to apply them. A button that opens onto nothing reads
 * as broken, so a table with nothing to filter has search alone.
 *
 * @example
 * ```tsx
 * <DataTableControlled
 *   data={users}
 *   columns={columns}
 *   getRowKey={(u) => u.id}
 *   pageSize={10}
 *   filterData={filterGroups}
 *   filterLabel="Filter users"
 *   searchFields={(row) => [row.name, row.email]}
 * />
 * ```
 */

import { useEffect, useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import type { ComboboxParsedItemGroup } from "@mantine/core";
import { SearchProvider, useSearch } from "@/lib/search";
import SearchField from "@/components/search";
import FilterSelect from "@/components/form/FilterSelect";
import DataTable, { type Column } from "./DataTable";

/**
 * Shown when a search or filter leaves no rows. Never the list's own
 * `emptyMessage`: that says the list has nothing in it, which is untrue
 * of a list whose rows were only filtered out, such as a hazard log.
 */
const NO_MATCH_MESSAGE = "Nothing matches your search or filter.";

export interface DataTableControlledProps<T> {
  /** Array of data rows */
  data: T[];
  /** Column definitions */
  columns: Column<T>[];
  /** Row click handler */
  onRowClick?: (row: T) => void;
  /** Whether a row may be opened, when only some may. See `DataTable`. */
  canOpenRow?: (row: T) => boolean;
  /** Whether a row still waits on its person. See `DataTable`. */
  isToDo?: (row: T) => boolean;
  /** Whether its person can no longer act on a row. See `DataTable`. */
  isMuted?: (row: T) => boolean;
  /** Loading state */
  loading?: boolean;
  /** Error message */
  error?: string | null;
  /**
   * What to say when the list has nothing in it, to someone shown no
   * `emptyAction`. A search or filter that leaves no rows says
   * `NO_MATCH_MESSAGE` instead, even in a list with nothing in it.
   */
  emptyMessage?: string;
  /**
   * What to draw in place of the table, search and filter included, when
   * there are no rows at all, usually an `ActionCard` that adds the first
   * one. A search or filter that matches nothing keeps the table, with
   * `NO_MATCH_MESSAGE`, so the person can still clear it. See `DataTable`.
   */
  emptyAction?: ReactElement;
  /** Unique key extractor */
  getRowKey: (row: T) => string | number;
  /** Rows per page (enables pagination) */
  pageSize?: number;
  /** Grouped filter options for FilterSelect */
  filterData?: (string | ComboboxParsedItemGroup)[];
  /** Label for the filter popover */
  filterLabel?: string;
  /** Accessibility label for filter button */
  filterAriaLabel?: string;
  /**
   * Extract searchable strings from a row. All returned strings are
   * matched against the search query (case-insensitive).
   */
  searchFields: (row: T) => (string | null | undefined)[];
  /**
   * Optional: resolve filter values to a predicate. Receives current
   * filter selections and returns a function that tests each row.
   * When not provided, filtering is disabled even if filterData is set.
   */
  filterPredicate?: (filters: string[]) => (row: T) => boolean;
  /**
   * Optional: called whenever the filtered dataset changes.
   * Useful for pages that display stats based on the visible data.
   */
  onFilteredData?: (data: T[]) => void;
  /**
   * Optional: a control for the table's own action, such as adding a
   * record, shown in the same row as search and filter, before them. Use
   * `ExtraButton`, never a button with words: it is an icon with a tooltip,
   * as search and filter are.
   */
  action?: ReactNode;
  /** The table's name for a screen reader, not shown on screen. See `DataTable`. */
  label?: string;
}

function DataTableControlledInner<T>({
  data,
  columns,
  onRowClick,
  canOpenRow,
  isToDo,
  isMuted,
  loading,
  error,
  emptyMessage,
  emptyAction,
  getRowKey,
  pageSize = 10,
  filterData,
  filterLabel = "Filter",
  filterAriaLabel = "Filter",
  searchFields,
  filterPredicate,
  onFilteredData,
  label,
  action,
}: DataTableControlledProps<T>) {
  const [filters, setFilters] = useState<string[]>([]);
  const { query, setQuery } = useSearch();

  const filteredData = useMemo(() => {
    let result = data;

    // Apply category filters
    if (filters.length > 0 && filterPredicate) {
      const predicate = filterPredicate(filters);
      result = result.filter(predicate);
    }

    // Apply search query
    if (query.trim()) {
      const lower = query.toLowerCase();
      result = result.filter((row) =>
        searchFields(row).some((field) => field?.toLowerCase().includes(lower)),
      );
    }

    return result;
  }, [data, filters, filterPredicate, query, searchFields]);

  useEffect(() => {
    onFilteredData?.(filteredData);
  }, [filteredData, onFilteredData]);

  const hasFilters =
    filterData !== undefined && filterData.length > 0 && filterPredicate !== undefined;

  const controls = (
    <>
      {action}
      <SearchField value={query} onChange={setQuery} variant="light" />
      {hasFilters && (
        <FilterSelect
          data={filterData}
          value={filters}
          onChange={setFilters}
          label={filterLabel}
          aria-label={filterAriaLabel}
        />
      )}
    </>
  );

  // Say how many rows are left once a search or filter narrows them,
  // since a sighted user sees the table shrink and nobody else does.
  const narrowed = query.trim() !== "" || filters.length > 0;
  const statusMessage = narrowed
    ? `${filteredData.length} ${filteredData.length === 1 ? "result" : "results"}`
    : "";

  return (
    <DataTable
      statusMessage={statusMessage}
      data={filteredData}
      columns={columns}
      onRowClick={onRowClick}
      canOpenRow={canOpenRow}
      isToDo={isToDo}
      isMuted={isMuted}
      loading={loading}
      error={error}
      // Once searched or filtered, an empty table answers the search,
      // whether or not the list had anything in it.
      emptyMessage={narrowed ? NO_MATCH_MESSAGE : emptyMessage}
      // Only for a list with nothing in it. The table sees the filtered
      // rows, so without this a search that matched nothing would swap the
      // table, and its search box, for the card.
      emptyAction={data.length === 0 ? emptyAction : undefined}
      getRowKey={getRowKey}
      pageSize={pageSize}
      fullControls
      controls={controls}
      label={label}
    />
  );
}

/**
 * DataTableControlled
 *
 * Wraps DataTable with integrated search and filter controls.
 * Provides its own SearchProvider so pages don't need to set one up.
 */
export default function DataTableControlled<T>(props: DataTableControlledProps<T>) {
  return (
    <SearchProvider>
      <DataTableControlledInner {...props} />
    </SearchProvider>
  );
}
