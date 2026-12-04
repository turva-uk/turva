/**
 * SupplierRowsView
 *
 * A view made up for the journey's user story 10, "CSO reads over import
 * from DCB0129": every row Turva read from the hazard table in a
 * supplier's DCB0129, each waiting for the CSO's decision. A row Turva
 * could not read is listed with the rest, so nothing is silently passed
 * over.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it saves nothing. Turva cannot read a supplier's document
 * yet (issue #57).
 */

import { Stack } from "@mantine/core";
import { IconAlertCircle } from "@/components/icons/appIcons";
import { GuidanceNote } from "@/components/message-cards";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { BodyText, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import {
  SAMPLE_SOURCE,
  SUPPLIER_ROWS,
  type SupplierRow,
  LABEL_ROOM,
} from "./supplierHazardTable";

/** The supplier's hazard in a row, or what Turva could see of it. */
function hazardOf(row: SupplierRow): string {
  return row.kind === "read" ? `${row.cells[0]} ${row.cells[1]}` : row.excerpt;
}

const columns: Column<SupplierRow>[] = [
  { header: "Row", render: (row) => String(row.row), width: "6rem" },
  { header: "Supplier's hazard", render: hazardOf },
  {
    header: "Read",
    render: (row) => (row.kind === "read" ? "Read" : "Could not be read"),
    width: "13rem",
  },
  { header: "Decision", render: () => "Not yet decided", width: "13rem" },
];

export default function SupplierRowsView() {
  const unreadable = SUPPLIER_ROWS.filter((row) => row.kind === "unreadable").length;
  const read = SUPPLIER_ROWS.length - unreadable;

  return (
    <Stack gap={LABEL_ROOM}>
      <Stack>
        <PageHeader title="What Turva found" subtitle={SAMPLE_SOURCE.title} />
        <GuidanceNote
          icon={<IconAlertCircle />}
          title="This list is a proposal, not a reading"
          description="Turva copied each row from the supplier's table without AI or text recognition. Nothing enters the hazard log until you have checked it against the supplier's own words and decided."
        />
        <BodyText>
          {SUPPLIER_ROWS.length} rows in {SAMPLE_SOURCE.table}: {read} read, {unreadable} could
          not be read. The supplier's details are as the document states them, not checked by
          Turva.
        </BodyText>
      </Stack>

      <HighlightAround label="Every row waits for your decision">
        <DataTable
          data={[...SUPPLIER_ROWS]}
          columns={columns}
          getRowKey={(row) => row.row}
          label="Rows read from the supplier's hazard table"
        />
      </HighlightAround>
    </Stack>
  );
}
