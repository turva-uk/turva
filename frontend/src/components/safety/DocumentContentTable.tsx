/**
 * DocumentContentTable Component
 *
 * One table from a safety document, drawn with `DataTable` so it looks
 * like Turva's other tables and becomes cards where its columns do not
 * fit. `readDocumentTable` decides which tables it can show exactly;
 * `DocumentNodes` draws the rest as plain tables.
 *
 * The rows stay in the document's order, all on one page, because the
 * order is part of the record. A table with no headings is a label and
 * its value, and stays a table at every width.
 *
 * When each row starts with a link to a section of the document, such as
 * HAZ-001 in the hazard log, the whole row opens that section instead.
 * The section takes the keyboard focus, as following a link would, so a
 * keyboard or screen reader user carries on from there.
 *
 * @example
 * ```tsx
 * <DocumentContentTable
 *   table={table}
 *   label="Hazards"
 *   renderNodes={(nodes) => renderAll(nodes, slug)}
 * />
 * ```
 */

import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";

import DataTable, { type Column } from "@/components/tables/DataTable";
import type { DocumentNode } from "@/lib/safety";

import { documentAnchor, type DocumentTableData, type RowTarget } from "./documentTable";
import classes from "./DocumentContentTable.module.css";

interface Row {
  index: number;
  cells: DocumentNode[][];
  target: RowTarget | null;
}

export interface DocumentContentTableProps {
  /** What to show, from `readDocumentTable` */
  table: DocumentTableData;
  /** The table's name for a screen reader, such as the heading above it */
  label: string;
  /** Draws a cell's nodes. `DocumentNodes` passes its own checks and rules. */
  renderNodes: (nodes: DocumentNode[]) => ReactNode;
}

/** Shows a section of the document, and moves the keyboard focus to it. */
function showSection(id: string): void {
  const section = document.getElementById(id);
  if (!section) return;

  // A heading takes focus only when told it can. -1 keeps it out of Tab's order.
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
  section.scrollIntoView();
}

export default function DocumentContentTable({
  table,
  label,
  renderNodes,
}: DocumentContentTableProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { headers, rows, targets } = table;
  const width = rows[0]?.length ?? 0;

  const columns = Array.from({ length: width }, (_, column): Column<Row> => ({
    header: headers?.[column] ?? "",
    render: (row) =>
      column === 0 && row.target ? (
        row.target.label
      ) : (
        <div className={classes.cell}>{renderNodes(row.cells[column] ?? [])}</div>
      ),
    // Room for "HAZ-001" on one line, as in `HazardTable`.
    width: column === 0 && targets ? "7.5rem" : undefined,
  }));

  /** Opens the row's section, and puts its address in the address bar. */
  function open({ target }: Row) {
    if (!target) return;

    const id = documentAnchor(target.fragment);
    const hash = `#${encodeURIComponent(id)}`;
    // Opening the section already in the address adds no second step for
    // Back, as a link would not. It must still scroll, so `showSection` does.
    void navigate({ hash }, { replace: location.hash === hash });
    showSection(id);
  }

  return (
    <div className={classes.table}>
      <DataTable<Row>
        data={rows.map((cells, index) => ({ index, cells, target: targets?.[index] ?? null }))}
        columns={columns}
        getRowKey={(row) => row.index}
        onRowClick={targets ? open : undefined}
        hideHeader={headers === null}
        label={label}
      />
    </div>
  );
}
