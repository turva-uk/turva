/**
 * SupplierDocumentsView
 *
 * A view made up for the journey's story 9, "The CSO uploads the
 * supplier's DCB0129": a safety file's supplier documents page, still
 * empty. It is where the CSO would keep the manufacturer's own safety
 * case, apart from the file's hazard log. Turva has no such page yet.
 *
 * With `highlighted`, a red highlight points at the upload button, for the
 * story's step. With `listed`, the page holds the supplier's DCB0129 once
 * uploaded, with a highlight on it to open, for story 10.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and its button does nothing. It is built only from shared
 * components, with sample data.
 */

import { Box, Stack } from "@mantine/core";
import AddButton from "@/components/button/AddButton";
import DataTable from "@/components/tables/DataTable";
import { IconFileText, IconShieldCheck } from "@/components/icons/appIcons";
import { GuidanceNote, StateMessage } from "@/components/message-cards";
import { BodyText, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import { SAMPLE_FILE, SAMPLE_SUPPLIER_DOCUMENT } from "./sampleSupplierDocument";

type SupplierDocument = typeof SAMPLE_SUPPLIER_DOCUMENT;

function doNothing(): void {}

type Props = {
  /** Point at the upload button, for the story's step */
  highlighted?: boolean;
  /** Show the supplier's DCB0129 as uploaded, highlighted to open */
  listed?: boolean;
};

export default function SupplierDocumentsView({ highlighted = false, listed = false }: Props) {
  const upload = <AddButton label="Upload a supplier safety case" onClick={doNothing} />;

  return (
    <Box maw={960}>
      <Stack gap="lg">
        <PageHeader
          title="Supplier documents"
          subtitle={SAMPLE_FILE.name}
          action={
            highlighted ? (
              <HighlightAround label="Press this" inline>
                {upload}
              </HighlightAround>
            ) : (
              upload
            )
          }
        />

        <BodyText>
          The manufacturer's own clinical safety case and its supporting documents. They are
          evidence the file relies on, kept apart from the file's own hazard log.
        </BodyText>

        <GuidanceNote
          icon={<IconShieldCheck />}
          title="Kept as received"
          description="Turva keeps a supplier's document as received. It never edits or replaces it."
        />

        {listed ? (
          <Box mt="lg">
            <HighlightAround label="Open this">
              <DataTable<SupplierDocument>
                label="Supplier documents"
                data={[SAMPLE_SUPPLIER_DOCUMENT]}
                getRowKey={(document) => document.id}
                onRowClick={doNothing}
                columns={[
                  {
                    header: "Document",
                    render: (document) => `${document.id}: ${document.title}`,
                  },
                  { header: "Supplier", render: (document) => document.supplier },
                  { header: "Version", render: (document) => document.version },
                  { header: "Uploaded", render: (document) => document.uploadedAtText },
                ]}
              />
            </HighlightAround>
          </Box>
        ) : (
          <StateMessage
            icon={<IconFileText />}
            colour="info"
            title="No supplier documents yet"
            description="Upload the supplier's DCB0129 clinical safety case to keep it with this file."
          />
        )}
      </Stack>
    </Box>
  );
}
