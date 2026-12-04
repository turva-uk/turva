/**
 * SourceComparisonView
 *
 * A view made up for the journey's user story 10, "CSO reads over import
 * from DCB0129": one row of the supplier's hazard table exactly as the
 * supplier wrote it, beside what Turva made of it, so the CSO can see
 * nothing was dropped or changed on the way in (TH-010).
 *
 * Not `ExtractionReview`: that works a risk level out from the supplier's
 * scores, and lets a row be left out without a reason, both of which the
 * storage proposal in `specifications/supplier-input-storage.md` rules
 * out. Here the supplier's scores stay with the supplier's row.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it saves nothing.
 */

import { SimpleGrid, Stack } from "@mantine/core";
import BaseCard from "@/components/base-card/BaseCard";
import RadioField from "@/components/form/RadioField";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { BodyText, Heading, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import {
  candidateFrom,
  H01,
  SAMPLE_SOURCE,
  SUPPLIER_HEADINGS,
  type ReadRow,
  LABEL_ROOM,
} from "./supplierHazardTable";

/** One labelled value in a two-column table. */
type Field = { label: string; value: string };

const fieldColumns: Column<Field>[] = [
  {
    header: "Field",
    // Wraps between words, never inside one: the table lets a cell break
    // anywhere, which split "Likelihood" across two lines.
    render: (field) => <span style={{ overflowWrap: "normal" }}>{field.label}</span>,
    width: "9rem",
  },
  { header: "Value", render: (field) => field.value },
];

/** The supplier's cells, each under its own heading. */
function asWritten(row: ReadRow): Field[] {
  return SUPPLIER_HEADINGS.map((heading, index) => ({
    label: heading,
    value: row.cells[index] ?? "",
  }));
}

/** What Turva made of the row: copies of the cells it maps, and no scores. */
function asRead(row: ReadRow): Field[] {
  const candidate = candidateFrom(row);

  return [
    { label: "Ref", value: candidate.ref },
    { label: "Hazard", value: candidate.hazard },
    { label: "Cause", value: candidate.cause },
    { label: "Effect", value: candidate.effect },
    { label: "Harm", value: candidate.harm },
    { label: "Controls", value: candidate.controls },
  ];
}

const DECISIONS = [
  { value: "add", label: "Add it to the hazard log as a new hazard" },
  { value: "link", label: "Link it to a hazard already in the log" },
  { value: "leave-out", label: "Leave it out, with a reason" },
];

function doNothing(): void {}

type Props = {
  /** The supplier's row to compare. Defaults to H-01. */
  row?: ReadRow;
};

export default function SourceComparisonView({ row = H01 }: Props) {
  const candidate = candidateFrom(row);

  return (
    <Stack gap={LABEL_ROOM}>
      <PageHeader
        title={`${candidate.ref} ${candidate.hazard}`}
        subtitle={`${SAMPLE_SOURCE.table}, row ${row.row}`}
      />
      <BodyText>
        Check what Turva read against the supplier's row. Each field should be the supplier's
        words, unchanged.
      </BodyText>

      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl" verticalSpacing={LABEL_ROOM}>
        <HighlightAround label="1. The supplier's words">
          <BaseCard h="100%">
            <Stack gap="sm">
              <Heading>The supplier's row, as written</Heading>
              <DataTable
                data={asWritten(row)}
                columns={fieldColumns}
                getRowKey={(field) => field.label}
                hideHeader
                label="The supplier's row, as written"
              />
            </Stack>
          </BaseCard>
        </HighlightAround>

        <HighlightAround label="2. What Turva read">
          <BaseCard h="100%">
            <Stack gap="sm">
              <Heading>What Turva made of it</Heading>
              <DataTable
                data={asRead(row)}
                columns={fieldColumns}
                getRowKey={(field) => field.label}
                hideHeader
                label="What Turva made of it"
              />
              <BodyText>
                The supplier's scores stay with their row. They are not carried over, and Turva
                works out no risk level from them.
              </BodyText>
            </Stack>
          </BaseCard>
        </HighlightAround>
      </SimpleGrid>

      {/* Made up: choosing does nothing, and nothing is saved. */}
      <HighlightAround label="3. Decide what happens to it">
        <RadioField
          label="What happens to this row"
          options={DECISIONS}
          value={null}
          onChange={doNothing}
        />
      </HighlightAround>
    </Stack>
  );
}
