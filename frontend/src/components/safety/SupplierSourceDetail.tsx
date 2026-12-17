/**
 * SupplierSourceDetail Component
 *
 * One supplier document a safety file records: who uploaded it and when,
 * what the document says about itself, and the checksum that proves which
 * exact document it is. The supplier-stated details are marked as not
 * verified by Turva, because Turva only copies what the document claims.
 *
 * The document itself is never shown here. A current member of the file's
 * team may download it, through `onDownload`; the page passes it only to
 * someone who may. A missing or damaged original is said plainly, and its
 * download is not offered, so nobody compares against bytes Turva cannot
 * vouch for. Why a download failed, `downloadFailure`, is said in red
 * beside the button, as well as by the page under its title.
 *
 * @example
 * ```tsx
 * <SupplierSourceDetail
 *   source={detail.source}
 *   uploadedBy={detail.history.at(-1)}
 *   onDownload={detail.can_edit ? download : undefined}
 * />
 * ```
 */

import { Box, Group, Stack } from "@mantine/core";

import IconTextButton from "@/components/button/IconTextButton";
import FormattedDate from "@/components/data/Date";
import { IconAlertCircle, IconAlertTriangle } from "@/components/icons/appIcons";
import { StateMessage } from "@/components/message-cards";
import { BodyText, BodyTextBold, ErrorMessage, Heading } from "@/components/typography";
import type { Commit, SupplierSource } from "@/lib/safety";

import { savedAt } from "./documentSaves";
import { fileKind, fileSize } from "./supplierSource";

export interface SupplierSourceDetailProps {
  source: SupplierSource;
  /** The commit that recorded the upload, the oldest in its history */
  uploadedBy?: Commit;
  /** Downloads the original. Left out for someone who may not download it. */
  onDownload?: () => void;
  /** True while a download is being prepared */
  downloading?: boolean;
  /** Why the last download failed, said beside the button */
  downloadFailure?: string | null;
}

const STATUS_TEXT: Record<SupplierSource["status"], string> = {
  active: "In use",
  superseded: "Superseded by a newer version",
  withdrawn: "Withdrawn",
};

function Detail({ label, children }: { label: string; children: string }) {
  return (
    <Group gap="sm" wrap="nowrap" align="flex-start">
      <BodyTextBold>{label}:</BodyTextBold>
      <BodyText>{children}</BodyText>
    </Group>
  );
}

export default function SupplierSourceDetail({
  source,
  uploadedBy,
  onDownload,
  downloading = false,
  downloadFailure = null,
}: SupplierSourceDetailProps) {
  const missing = source.original_available === false;

  return (
    <Stack gap="lg">
      {missing && (
        <Box role="alert">
          <StateMessage
            icon={<IconAlertCircle />}
            colour="alert"
            title="The original is not available"
            description="The safety file does not hold this document whole, so it cannot be downloaded or compared. Ask an administrator to inspect the file. The record below is unchanged."
          />
        </Box>
      )}
      {source.status === "withdrawn" && (
        <StateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="This document was withdrawn"
          description={source.withdrawn_reason}
        />
      )}

      <Stack gap="xs">
        <Detail label="Status">{STATUS_TEXT[source.status]}</Detail>
        {source.superseded_by && <Detail label="Replaced by">{source.superseded_by}</Detail>}
        {source.supersedes && <Detail label="Replaces">{source.supersedes}</Detail>}
        <Group gap="sm">
          <BodyTextBold>Uploaded:</BodyTextBold>
          {uploadedBy ? (
            <BodyText>
              by {uploadedBy.author_name}, {savedAt(uploadedBy)}
            </BodyText>
          ) : (
            <BodyText>Not recorded</BodyText>
          )}
        </Group>
      </Stack>

      <Stack gap="xs">
        <Heading>What the document says about itself</Heading>
        <BodyText>
          Not verified by Turva. These are copied from the document as uploaded.
        </BodyText>
        <Detail label="Supplier">{source.supplier || "Not stated"}</Detail>
        <Detail label="Document reference">{source.supplier_reference || "Not stated"}</Detail>
        <Detail label="Version">{source.supplier_version || "Not stated"}</Detail>
        <Group gap="sm">
          <BodyTextBold>Supplier's date:</BodyTextBold>
          {source.supplier_date ? (
            <BodyText>
              <FormattedDate date={source.supplier_date} format="long" />
            </BodyText>
          ) : (
            <BodyText>Not stated</BodyText>
          )}
        </Group>
      </Stack>

      <Stack gap="xs">
        <Heading>The file</Heading>
        <Detail label="Type">{`${fileKind(source.original.media_type)}, ${fileSize(source.original.size_bytes)}`}</Detail>
        <Detail label="Uploaded as">
          {source.original.supplied_filename || "Not recorded"}
        </Detail>
        <Detail label="SHA-256 checksum">{source.original.sha256}</Detail>
        <BodyText>
          The checksum identifies this exact document. Anyone holding a copy can check it is the
          same one.
        </BodyText>
      </Stack>

      {onDownload && !missing && (
        <Group justify="flex-end">
          <IconTextButton
            icon="download"
            label="Download the original"
            onClick={onDownload}
            loading={downloading}
            disabled={downloading}
          />
        </Group>
      )}
      {onDownload && !missing && downloadFailure && (
        <ErrorMessage>{downloadFailure}</ErrorMessage>
      )}
    </Stack>
  );
}
