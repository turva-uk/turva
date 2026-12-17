/**
 * HazardTable Component
 *
 * A safety file's hazard log: each hazard with its cause, its risk level
 * before and after mitigation, and where it stands. The levels arrive
 * derived by the server and are shown by `RiskScoreBadge`, number and
 * words together. A hazard added from a supplier's document names the
 * supplier's rows it came from beneath its title.
 */

import { Stack } from "@mantine/core";
import type { ReactElement, ReactNode } from "react";

import { BodyText, FieldDescription } from "@/components/typography";
import { type Column } from "@/components/tables/DataTable";
import DataTableControlled from "@/components/tables/DataTableControlled";
import { raisedScores, type Hazard } from "@/lib/safety";

import HazardStatusBadge from "./HazardStatusBadge";
import { HAZARD_STATUS_LABELS, hazardStatusLabel } from "./hazardStatus";
import RiskScoreBadge from "./RiskScoreBadge";

/** The supplier rows a hazard came from, by the supplier's reference where it has one. */
function supplierItems(hazard: Hazard): string {
  return (hazard.source ?? [])
    .map((reference) => reference.supplier_id || reference.ref)
    .join(", ");
}

const columns: Column<Hazard>[] = [
  {
    header: "Ref",
    render: (hazard) => hazard.id,
    accessor: (hazard) => hazard.id,
    // Room for "HAZ-002" on one line: at 6rem it broke at the hyphen.
    width: "7.5rem",
  },
  {
    header: "Hazard",
    render: (hazard) =>
      hazard.source?.length ? (
        <Stack gap={2}>
          <BodyText>{hazard.title}</BodyText>
          <FieldDescription>From a supplier: {supplierItems(hazard)}</FieldDescription>
        </Stack>
      ) : (
        hazard.title
      ),
    accessor: (hazard) => hazard.title,
  },
  {
    header: "Cause",
    render: (hazard) => hazard.cause,
  },
  {
    header: "Initial risk",
    render: (hazard) => <RiskScoreBadge assessment={hazard.initial} withScores />,
    accessor: (hazard) => hazard.initial.risk_level,
  },
  {
    header: "Residual risk",
    render: (hazard) =>
      raisedScores(hazard.initial, hazard.residual).length > 0 ? (
        <Stack gap={4}>
          <RiskScoreBadge assessment={hazard.residual} withScores />
          <BodyText>Higher than initial</BodyText>
        </Stack>
      ) : (
        <RiskScoreBadge assessment={hazard.residual} withScores />
      ),
    // An unassessed residual sorts with the level 5 hazards, the worst, so it
    // never sinks to the foot of the log. A sort position only: it is never
    // shown as a level (TH-008).
    accessor: (hazard) => hazard.residual?.risk_level ?? 5,
  },
  {
    header: "Status",
    render: (hazard) => <HazardStatusBadge status={hazard.status} />,
    accessor: (hazard) => hazard.status,
    // Wide enough for "TRANSFERRED", the longest status, so a squeezed
    // table cannot split "CLOSED" into "CLOSE" and "D". Badges elsewhere
    // may still wrap a long label to fit a narrow box.
    width: "11rem",
  },
];

export interface HazardTableProps {
  /**
   * The table's own action, such as an add button, shown in the row with
   * search and filter. See `DataTableControlled`.
   */
  action?: ReactNode;
  /**
   * Drawn in place of the table when there are no hazards at all, usually
   * an `ActionCard` that adds the first one. Pass it only to someone who
   * may add. See `DataTableControlled`.
   */
  emptyAction?: ReactElement;
  hazards: Hazard[];
  /** Keep unavailable evidence distinct from a successful empty log. */
  error?: string | null;
  loading?: boolean;
  /** Called when a hazard is chosen */
  onSelect?: (hazard: Hazard) => void;
  /** The table's name for a screen reader, not shown on screen */
  label?: string;
  /** What to say when the log is empty */
  emptyMessage?: string;
}

/** The status words the filter offers, in the order they are offered. */
const STATUS_FILTERS = HAZARD_STATUS_LABELS;

/** The words a hazard's status shows as, a status Turva does not know included. */
function statusLabel(hazard: Hazard): string {
  return hazardStatusLabel(hazard.status);
}

export default function HazardTable({
  action,
  emptyAction,
  hazards,
  onSelect,
  error,
  loading,
  label,
  emptyMessage = "No hazards in the log. An empty hazard log is not evidence of a safe system.",
}: HazardTableProps) {
  return (
    <DataTableControlled
      action={action}
      searchFields={(hazard) => [hazard.id, hazard.title, hazard.cause, hazard.harm]}
      filterData={STATUS_FILTERS}
      filterLabel="Hazard status"
      filterAriaLabel="Filter by hazard status"
      filterPredicate={(filters) => (hazard) =>
        filters.length === 0 || filters.includes(statusLabel(hazard))
      }
      data={hazards}
      error={error}
      loading={loading}
      columns={columns}
      getRowKey={(hazard) => hazard.id}
      onRowClick={onSelect}
      label={label}
      emptyMessage={emptyMessage}
      emptyAction={emptyAction}
    />
  );
}
