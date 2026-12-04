/**
 * SupplierDocumentView
 *
 * A view made up for the journey's story 9, "The CSO uploads the
 * supplier's DCB0129": the page of one supplier document, once Turva has
 * stored it. It lists what the CSO said about the document and what Turva
 * recorded when it arrived, offers the original back unchanged, and points
 * to the next step, reading the document's hazards. Turva has no such page
 * yet.
 *
 * With `highlighted`, red highlights point at what to read: what Turva
 * kept, then the next step.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and its buttons do nothing. It is built only from shared
 * components, with sample data.
 */

import { Box, Button, Group, Stack } from "@mantine/core";
import type { ReactNode } from "react";
import BaseCard from "@/components/base-card/BaseCard";
import IconTextButton from "@/components/button/IconTextButton";
import NextStepCard from "@/components/safety/NextStepCard";
import { BodyText, BodyTextBold, FieldDescription, PageHeader } from "@/components/typography";
import type { SafetyProcess } from "@/lib/safety";
import HighlightAround from "../HighlightAround";
import { SAMPLE_CSO, SAMPLE_FILE, SAMPLE_SUPPLIER_DOCUMENT } from "./sampleSupplierDocument";
import classes from "./SupplierDocumentView.module.css";

/** One fact about the document: what it is, its value, and an optional note. */
type Detail = {
  label: string;
  value: string;
  note?: string;
};

/** Where the file stands once the supplier's safety case is in it. */
const SAMPLE_PROCESS: SafetyProcess = {
  steps: [
    {
      id: "supplier-safety-case",
      title: "Upload the supplier's safety case",
      guide: "docs/guide/supplier-safety-case.md",
      cites: [],
      done: true,
      reasons: [],
    },
    {
      id: "supplier-hazards",
      title: "Read its hazards",
      guide: "docs/guide/supplier-hazards.md",
      cites: [],
      done: false,
      reasons: ["The supplier's hazards are not yet in this file's hazard log."],
    },
  ],
  next_step: "supplier-hazards",
};

function doNothing(): void {}

/**
 * *children*, with a highlight labelled *label* round them and room above
 * for the label, or just *children* without a label.
 */
function Highlighted({ label, children }: { label?: string; children: ReactNode }) {
  if (!label) {
    return children;
  }

  return (
    <Box mt="xl">
      <HighlightAround label={label}>{children}</HighlightAround>
    </Box>
  );
}

type Props = {
  /** Point at what to read, for the story's step */
  highlighted?: boolean;
  /** Offer to see what Turva read from it, highlighted, for story 10 */
  readHazards?: boolean;
};

export default function SupplierDocumentView({
  highlighted = false,
  readHazards = false,
}: Props) {
  const supplierDocument = SAMPLE_SUPPLIER_DOCUMENT;
  const details: Detail[] = [
    { label: "Supplier", value: supplierDocument.supplier },
    { label: "Document reference", value: supplierDocument.reference },
    { label: "Version", value: supplierDocument.version },
    {
      label: "Supplier's date",
      value: supplierDocument.supplierDateText,
      note: "As stated by the document. Not verified by Turva.",
    },
    { label: "Why it is in this file", value: supplierDocument.reason },
    { label: "Uploaded by", value: `${SAMPLE_CSO.name} (${SAMPLE_CSO.email})` },
    { label: "Uploaded on", value: supplierDocument.uploadedAtText },
    { label: "File", value: supplierDocument.fileName },
    {
      label: "File type and size",
      value: `${supplierDocument.fileType}, ${supplierDocument.fileSize}`,
    },
  ];

  return (
    <Box maw={960}>
      <Stack gap="lg">
        <PageHeader
          title={`${supplierDocument.id}: ${supplierDocument.title}`}
          subtitle={SAMPLE_FILE.name}
        />

        <BodyText>
          Turva keeps this document exactly as it was uploaded. The download is the same file,
          byte for byte.
        </BodyText>

        <Highlighted label={highlighted ? "1. Read what Turva kept" : undefined}>
          <BaseCard>
            <Stack gap="md">
              <dl className={classes.details}>
                {details.map(({ label, value, note }) => (
                  <div key={label} className={classes.detail}>
                    <dt>
                      <BodyTextBold>{label}</BodyTextBold>
                    </dt>
                    <dd className={classes.value}>
                      <BodyText>{value}</BodyText>
                      {note && <FieldDescription>{note}</FieldDescription>}
                    </dd>
                  </div>
                ))}
              </dl>

              <Group>
                <IconTextButton
                  icon="download"
                  label="Download the original"
                  variant="outline"
                  onClick={doNothing}
                />
              </Group>
            </Stack>
          </BaseCard>
        </Highlighted>

        <Highlighted label={highlighted ? "2. Then read its hazards" : undefined}>
          {/* Its buttons line up along their foot, with room for a label above. */}
          <Box className={classes.nextStep}>
            <NextStepCard
              process={SAMPLE_PROCESS}
              onOpenGuide={doNothing}
              action={
                readHazards ? (
                  // Room above, so the label clears the line above the buttons.
                  <Box pt="xl">
                    <HighlightAround label="Press this" inline>
                      <Button size="md" onClick={doNothing}>
                        See what Turva read
                      </Button>
                    </HighlightAround>
                  </Box>
                ) : undefined
              }
            />
          </Box>
        </Highlighted>
      </Stack>
    </Box>
  );
}
