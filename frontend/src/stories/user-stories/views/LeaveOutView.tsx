/**
 * LeaveOutView
 *
 * A view made up for the journey's user story 10, "CSO reads over import
 * from DCB0129": the CSO leaving one of the supplier's hazards out of the
 * hazard log. A row is never left out without a reason, and the supplier's
 * row stays in the file with the decision beside it.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it saves nothing.
 */

import { Stack } from "@mantine/core";
import { TextAreaField } from "@/components/form";
import RadioField from "@/components/form/RadioField";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { BodyText, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import HighlightedButtonPair from "../HighlightedButtonPair";
import {
  candidateFrom,
  H05,
  H05_REASON,
  SAMPLE_SOURCE,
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

const DECISIONS = [
  { value: "add", label: "Add it to the hazard log as a new hazard" },
  { value: "link", label: "Link it to a hazard already in the log" },
  { value: "leave-out", label: "Leave it out, with a reason" },
];

function doNothing(): void {}

export default function LeaveOutView() {
  const candidate = candidateFrom(H05);
  const fields: Field[] = [
    { label: "Cause", value: candidate.cause },
    { label: "Effect", value: candidate.effect },
    { label: "Harm", value: candidate.harm },
    { label: "Controls", value: candidate.controls },
  ];

  return (
    <Stack gap={LABEL_ROOM}>
      <PageHeader
        title={`${candidate.ref} ${candidate.hazard}`}
        subtitle={`${SAMPLE_SOURCE.table}, row ${H05.row}`}
      />
      <DataTable
        data={fields}
        columns={fieldColumns}
        getRowKey={(field) => field.label}
        hideHeader
        label="The supplier's row, as written"
      />

      {/* Made up: the choice is fixed, and nothing is saved. */}
      <HighlightAround label="1. Choose to leave it out">
        <RadioField
          label="What happens to this row"
          options={DECISIONS}
          value="leave-out"
          onChange={doNothing}
        />
      </HighlightAround>
      <HighlightAround label="2. Give the reason">
        <TextAreaField
          label="Why it is left out"
          required
          description="A row cannot be left out without a reason. It is recorded in your name."
          autosize
          defaultValue={H05_REASON}
        />
      </HighlightAround>
      <BodyText>
        The supplier's row stays in the file, with your decision and reason beside it. You can
        change the decision later, and the record of this one is kept.
      </BodyText>

      {/* The real ButtonPair, with the main button highlighted. Both do nothing. */}
      <HighlightedButtonPair acceptLabel="Leave it out" label="3. Press to leave it out" />
    </Stack>
  );
}
