/**
 * SupplierAuditTrailView
 *
 * A view made up for the journey's story 9, "The CSO uploads the
 * supplier's DCB0129": the safety file's audit trail just after the
 * upload, its newest change the supplier's safety case, attributed to the
 * lead CSO who uploaded it. The page is drawn as Turva's real audit trail
 * page is, with the real AuditTrailTable; only the upload row is made up,
 * as Turva cannot upload a supplier document yet.
 *
 * With `highlighted`, a red highlight points at the newest row, the upload,
 * to read. The table is the real one, so the highlight is drawn over the
 * row from where it sits on the page, not wrapped round it.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports. It is built only from shared components, with sample data.
 */

import { Box, Stack } from "@mantine/core";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import AuditTrailTable from "@/components/safety/AuditTrailTable";
import { BodyText, PageHeader } from "@/components/typography";
import type { Commit } from "@/lib/safety";
import Highlight from "../Highlight";
import type { HighlightBox } from "../highlights";
import { SAMPLE_CSO, SAMPLE_FILE, SAMPLE_SUPPLIER_DOCUMENT } from "./sampleSupplierDocument";

/** The file's changes, newest first, as the server sends them. */
const SAMPLE_HISTORY: readonly Commit[] = [
  {
    short_sha: "4e1c9a07",
    subject: `Upload supplier safety case ${SAMPLE_SUPPLIER_DOCUMENT.id}`,
    author_name: SAMPLE_CSO.name,
    author_email: SAMPLE_CSO.email,
    committed_at: SAMPLE_SUPPLIER_DOCUMENT.uploadedAt,
  },
  {
    short_sha: "b7d2f310",
    subject: "feat(team): record named CSOs and accountability",
    author_name: SAMPLE_CSO.name,
    author_email: SAMPLE_CSO.email,
    committed_at: "2026-12-02T15:18:00Z",
  },
  {
    short_sha: "09a6e5c2",
    subject: `feat: create safety file for ${SAMPLE_FILE.name}`,
    author_name: SAMPLE_CSO.name,
    author_email: SAMPLE_CSO.email,
    committed_at: "2026-11-27T09:05:00Z",
  },
];

/**
 * *children*, with a highlight labelled *label* over the first row of the
 * table inside them, placed from where the row sits and moved as it moves.
 */
function HighlightFirstRow({ label, children }: { label: string; children: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<HighlightBox | null>(null);

  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;

    function place(): void {
      const row = element?.querySelector("tbody tr");
      if (!element || !row) return;

      const areaBox = element.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      if (areaBox.width === 0 || areaBox.height === 0) return;

      setBox({
        x: (rowBox.left - areaBox.left) / areaBox.width,
        y: (rowBox.top - areaBox.top) / areaBox.height,
        width: rowBox.width / areaBox.width,
        height: rowBox.height / areaBox.height,
      });
    }

    place();

    const observer = new ResizeObserver(place);
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return (
    <Box ref={area} pos="relative">
      {children}
      {box && <Highlight box={box} label={label} />}
    </Box>
  );
}

type Props = {
  /** Point at the newest row, the upload, for the story's step */
  highlighted?: boolean;
};

export default function SupplierAuditTrailView({ highlighted = false }: Props) {
  const table = <AuditTrailTable history={SAMPLE_HISTORY} label="Change history" />;

  return (
    <Box maw={960}>
      <Stack gap="lg">
        <PageHeader title="Audit trail" subtitle={SAMPLE_FILE.name} />

        <BodyText>
          Every change is a commit attributed to the person who made it. This is the record a
          regulator or a court would examine.
        </BodyText>

        {highlighted ? <HighlightFirstRow label="Read this">{table}</HighlightFirstRow> : table}
      </Stack>
    </Box>
  );
}
