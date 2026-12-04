/**
 * SignedOffReportView
 *
 * A view made up for the journey's user story 13, "CSO signs off the DCB0160":
 * the clinical safety case report once the CSO has approved it, with its
 * sign-off table filled in, as the deployment template leaves it to be.
 * The file's status reads "Approved by the CSO".
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports. Who may sign, and whether Turva or the CSO fills the table in,
 * are for a Clinical Safety Officer to decide.
 */

import { Stack } from "@mantine/core";
import SafetyStatusBadge from "@/components/safety/SafetyStatusBadge";
import DataTable, { type Column } from "@/components/tables/DataTable";
import { BodyText, Heading, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import { APPROVED_VERSION, SAMPLE_FILE, SIGNED_ON, SIGNER } from "./signOffSample";

/** One row of the sign-off table: a label and what is recorded against it. */
type SignOffRow = {
  label: string;
  value: string;
};

const ROWS: SignOffRow[] = [
  { label: "Clinical Safety Officer", value: SIGNER.name },
  { label: "Professional registration", value: SIGNER.registration },
  { label: "Signature date", value: SIGNED_ON },
  { label: "Approved for go-live", value: "Yes" },
  { label: "Version approved", value: APPROVED_VERSION },
];

const COLUMNS: Column<SignOffRow>[] = [
  { header: "Field", render: (row) => row.label },
  { header: "Recorded", render: (row) => row.value },
];

export default function SignedOffReportView() {
  return (
    <Stack gap="lg">
      <PageHeader
        title="Clinical safety case report"
        subtitle={SAMPLE_FILE.name}
        action={
          <HighlightAround label="1. Now approved" inline>
            <SafetyStatusBadge status="approved" />
          </HighlightAround>
        }
        actionAlign="center"
      />

      <Stack gap="sm">
        <Heading>6. Conclusion and sign-off</Heading>
        <HighlightAround label="2. Read the sign-off">
          <DataTable
            data={ROWS}
            columns={COLUMNS}
            getRowKey={(row) => row.label}
            hideHeader
            label="Sign-off"
          />
        </HighlightAround>
        <BodyText>
          Approval is a judgement made by a named, registered individual on the evidence in this
          file. It is not produced by generating this document.
        </BodyText>
      </Stack>
    </Stack>
  );
}
