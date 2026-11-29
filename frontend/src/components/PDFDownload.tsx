/**
 * PDFDownload Component
 *
 * The safety file as one draft PDF, offered as an ordinary `ActionCard`, so
 * it sits in the file's overview beside the other parts and looks like
 * them. The PDF is built from the version the page opened: that commit goes
 * with the request as `expected_head`, so a file changed since is refused
 * rather than built from a version the reader has not seen (TH-007).
 *
 * It says plainly that the PDF is a draft, not approval to deploy, and
 * names the version it is fixed to. A failure says so, and never claims a
 * PDF was prepared.
 *
 * @example
 * ```tsx
 * <PDFDownload key={detail.head_sha} slug={file.slug} head={detail.head_sha} />
 * ```
 */

import { Box, Stack } from "@mantine/core";
import { useEffect, useRef, useState } from "react";

import { api, ApiError } from "../api/client";
import ActionCard from "./action-card";
import { IconAlertCircle, IconDownload } from "./icons/appIcons";
import { StateMessage } from "./message-cards";
import { BodyText } from "./typography";

export function PDFDownload({ slug, head }: { slug: string; head: string }) {
  const pending = useRef(false);
  const objectUrl = useRef<string | null>(null);
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [prepared, setPrepared] = useState(false);
  const version = head.slice(0, 8);

  // Let go of the last file when the page closes.
  useEffect(
    () => () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  async function prepare() {
    // One request at a time, however quickly the button is pressed.
    if (pending.current) return;
    pending.current = true;
    setWorking(true);
    setFailure(null);
    setPrepared(false);

    try {
      const file = await api.download(`/safety-files/${slug}/pdf/?expected_head=${head}`);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(file);

      const link = window.document.createElement("a");
      link.href = objectUrl.current;
      link.download = `${slug}-${version}.pdf`;
      link.click();
      setPrepared(true);
    } catch (error) {
      setFailure(
        error instanceof ApiError ? error.message : "Something went wrong. Please try again.",
      );
    } finally {
      pending.current = false;
      setWorking(false);
    }
  }

  return (
    <Stack gap="xs">
      <ActionCard
        icon={<IconDownload />}
        title="Draft safety file"
        subtitle={`Fixed to version ${version}: the documents, every hazard narrative and the mitigation evidence, as one PDF. Attachments are references, not embedded. It is a draft, not approval to deploy.`}
        buttonLabel="Download draft safety file (PDF)"
        onClick={() => void prepare()}
        disabled={working}
        disabledReason="Preparing the PDF. The first build may take a few seconds."
      />
      {failure && (
        <Box role="alert">
          <StateMessage
            icon={<IconAlertCircle />}
            colour="alert"
            title="Could not prepare the PDF"
            description={failure}
          />
        </Box>
      )}
      {prepared && (
        <Box role="status">
          <BodyText>
            PDF prepared for version {version}. Check your browser downloads. It is a draft, not
            approval to deploy.
          </BodyText>
        </Box>
      )}
    </Stack>
  );
}
