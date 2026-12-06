/**
 * UploadSupplierDocumentView
 *
 * A view made up for the journey's story 9, "The CSO uploads the
 * supplier's DCB0129": the form for uploading a supplier's safety case to
 * a safety file, filled in. With `refused`, it shows the form after Turva
 * turned down a scanned copy it could not read, with the error directly
 * below the page title. Turva has no such form yet.
 *
 * With `highlights`, red highlights number what the CSO does in order:
 * `"upload"` the details, the file and the upload button; `"another-file"`
 * the refusal, the file and the upload button, for the step after a refusal.
 *
 * There is no shared file field, so `SupplierFileField` here is a made-up
 * one: Mantine's FileInput, styled to sit beside the form's TextField.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it uploads nothing. Apart from the file field and the
 * button pair, drawn here so the upload button alone can be highlighted,
 * it is built only from shared components, with sample data.
 */

import { Box, FileInput, Stack, type FileInputProps } from "@mantine/core";
import type { ReactNode } from "react";
import ButtonPair from "@/components/button/ButtonPair";
import { DateField, TextAreaField, TextField } from "@/components/form";
import { DRAFT_KEPT } from "@/components/form/Form/FormStatus";
import { IconAlertCircle } from "@/components/icons/appIcons";
import { StateMessage } from "@/components/message-cards";
import { BodyText, ErrorMessage, PageHeader } from "@/components/typography";
import FieldDescription from "@/components/typography/FieldDescription";
import HighlightAround from "../HighlightAround";
import HighlightedButtonPair from "../HighlightedButtonPair";
import {
  SAMPLE_SCANNED_FILE_NAME,
  SAMPLE_SUPPLIER_DOCUMENT,
  UNREADABLE_DOCUMENT,
} from "./sampleSupplierDocument";
import classes from "./UploadSupplierDocumentView.module.css";

const fieldStyles = {
  label: {
    fontSize: "var(--mantine-font-size-md)",
    color: "var(--mantine-color-text)",
    marginBottom: "0.25rem",
  },
  input: {
    fontSize: "var(--mantine-font-size-md)",
    fontWeight: 500,
  },
  required: { color: "var(--mantine-color-secondary-5)" },
};

type SupplierFileFieldProps = Omit<FileInputProps, "value" | "onChange" | "multiple"> & {
  /** The name of the file chosen, shown as the field's value */
  fileName: string;
};

/** A made-up file field, drawn like TextField, showing a file already chosen. */
function SupplierFileField({ fileName, description, error, ...props }: SupplierFileFieldProps) {
  const chosen = new File([], fileName);

  return (
    <FileInput
      {...props}
      value={chosen}
      onChange={doNothing}
      description={description ? <FieldDescription>{description}</FieldDescription> : undefined}
      error={error ? <ErrorMessage>{error}</ErrorMessage> : undefined}
      size="md"
      styles={fieldStyles}
      classNames={{ root: classes.fileField }}
    />
  );
}

function doNothing(): void {}

/** Which highlights to show: none, filling in the form, or choosing another file. */
export type UploadHighlights = "none" | "upload" | "another-file";

/** The labels of each set of highlights, by what they point at, in order. */
const LABELS: Record<
  UploadHighlights,
  { refusal?: string; details?: string; file?: string; upload?: string }
> = {
  none: {},
  upload: {
    details: "1. Say whose it is and why",
    file: "2. Choose the file",
    upload: "3. Press to upload",
  },
  "another-file": {
    refusal: "1. Read why",
    file: "2. Choose the Word copy",
    upload: "3. Press to upload",
  },
};

/**
 * *children* across the form, with a highlight labelled *label* round them
 * and room above for the label, or just *children* without a label.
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
  /** Show the form after Turva refused a scanned copy it could not read */
  refused?: boolean;
  /** Which highlights to show, for the story's step */
  highlights?: UploadHighlights;
};

export default function UploadSupplierDocumentView({
  refused = false,
  highlights = "none",
}: Props) {
  const supplierDocument = SAMPLE_SUPPLIER_DOCUMENT;
  const fileName = refused ? SAMPLE_SCANNED_FILE_NAME : supplierDocument.fileName;
  const labels = LABELS[highlights];
  return (
    <Box maw={960}>
      <Stack gap="lg">
        <PageHeader title="Upload a supplier safety case" />

        {refused && (
          // Not FormStatus: it scrolls itself into view as it appears, which
          // would push the story's caption off the screen.
          <Highlighted label={labels.refusal}>
            <Box role="alert">
              <StateMessage
                icon={<IconAlertCircle />}
                colour="alert"
                title="Document not uploaded"
                description={`${UNREADABLE_DOCUMENT} ${DRAFT_KEPT}`}
              />
            </Box>
          </Highlighted>
        )}

        <BodyText>
          Say whose document it is and which version, so anyone reading the file can find the
          same document. Turva keeps the file exactly as you upload it.
        </BodyText>

        <Highlighted label={labels.details}>
          <Stack gap="lg">
            <TextField label="Supplier" defaultValue={supplierDocument.supplier} required />
            <TextField
              label="Document reference"
              description="The supplier's own reference for the document."
              defaultValue={supplierDocument.reference}
              required
            />
            <TextField label="Version" defaultValue={supplierDocument.version} required />
            <DateField
              label="Supplier's date"
              description="The date the document gives itself."
              defaultValue={supplierDocument.supplierDate}
              required
            />
            <TextAreaField
              label="Why it is in this file"
              defaultValue={supplierDocument.reason}
              autosize
              minRows={2}
              required
            />
          </Stack>
        </Highlighted>
        <Highlighted label={labels.file}>
          <SupplierFileField
            label="Document"
            description="The Word version, or a PDF with text in it."
            fileName={fileName}
            error={
              refused ? "This looks like a scanned image, with no text to read." : undefined
            }
            required
          />
        </Highlighted>

        {/* The real ButtonPair, with the upload button highlighted when the
            step asks. Both do nothing: the view uploads nothing. */}
        {labels.upload ? (
          <HighlightedButtonPair acceptLabel="Upload" label={labels.upload} />
        ) : (
          <ButtonPair acceptLabel="Upload" onAccept={doNothing} onCancel={doNothing} />
        )}
      </Stack>
    </Box>
  );
}
