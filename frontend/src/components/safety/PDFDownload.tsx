/**
 * PDFDownload Component
 *
 * Downloads a draft of the safety file as a PDF, offered as an ordinary
 * `ActionCard`, so it sits in the file's overview beside the other parts
 * and looks like them. The PDF is built from the version the page opened.
 * The opened commit goes with the request as `expected_head`, so if the
 * file has changed since, the server refuses rather than building a PDF of
 * a version the reader has not seen (TH-007).
 *
 * It says plainly that the PDF is a draft, not approval to deploy, and
 * names the version it is fixed to. A failure never claims a PDF was
 * prepared. The reason goes to `onFailure`, and the page must show it
 * directly below its title, with `FormStatus`, which takes the focus and
 * scrolls into view. The card repeats the reason in red beneath it. That
 * line is not an alert, so a screen reader announces the failure once.
 * Trying again clears both.
 *
 * The download defaults to `downloadPdf` in `@/lib/safety`; stories and
 * tests pass a stand-in, as for `previewAssessment`.
 *
 * @example
 * ```tsx
 * <PageHeader title={file.name} />
 * {failure && (
 *   <FormStatus variant="error" title="Could not prepare the PDF" description={failure} />
 * )}
 * <PDFDownload slug={file.slug} head={detail.head_sha} onFailure={setFailure} />
 * ```
 */

import { Box, Stack } from "@mantine/core";
import { useEffect, useRef, useState } from "react";

import { ApiError } from "@/api/client";
import ActionCard from "@/components/action-card";
import { IconDownload } from "@/components/icons/appIcons";
import { BodyText, ErrorMessage } from "@/components/typography";
import { downloadPdf } from "@/lib/safety";

export interface PDFDownloadProps {
  /** The safety file's slug */
  slug: string;
  /** The full commit the page opened, which the PDF is fixed to */
  head: string;
  /** Given why the PDF could not be prepared, for the page to show, or null as each try starts */
  onFailure: (message: string | null) => void;
  /** Given the version a PDF was prepared for, for the page to show, or null as each try starts */
  onPrepared?: (version: string | null) => void;
  /** Fetches the PDF. Defaults to `downloadPdf`; stories and tests pass a stand-in. */
  download?: (slug: string, head: string) => Promise<Blob>;
}

export default function PDFDownload({
  slug,
  head,
  onFailure,
  onPrepared,
  download = downloadPdf,
}: PDFDownloadProps) {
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
    onFailure(null);
    onPrepared?.(null);
    setPrepared(false);

    try {
      const file = await download(slug, head);
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(file);

      const link = window.document.createElement("a");
      link.href = objectUrl.current;
      link.download = `${slug}-${version}.pdf`;
      link.click();
      setPrepared(true);
      onPrepared?.(version);
    } catch (error) {
      const reason =
        error instanceof ApiError ? error.message : "Something went wrong. Please try again.";
      setFailure(reason);
      onFailure(reason);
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
        subtitle={`Fixed to version ${version}. The documents, every hazard narrative and the mitigation evidence, as one PDF. Attachments are references, not embedded. It is a draft, not approval to deploy.`}
        buttonLabel="Download draft safety file (PDF)"
        onClick={() => void prepare()}
        disabled={working}
        disabledReason="Preparing the PDF. The first build may take a few seconds."
      />
      {failure && <ErrorMessage>{failure}</ErrorMessage>}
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
