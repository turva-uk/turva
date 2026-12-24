/**
 * MitigationDetail Component
 *
 * One mitigation in full: its status, responsible person and control
 * type; its implementation and verification evidence; the hazards it
 * addresses; and its recorded narrative. The hazards are a table, each
 * row opening that hazard's own page, as `HazardDetail` shows its
 * mitigations. It says plainly that a mitigation's status and links never
 * change a hazard's assessment, and that a recorded verification is the
 * author's judgement.
 *
 * Last is the narrative, drawn by `DocumentNodes` from the reading the
 * server proved its save with, as `HazardDetail` draws a hazard's (see
 * `SAFETY.md`).
 *
 * @example
 * ```tsx
 * <MitigationDetail
 *   mitigation={detail.mitigation}
 *   hazards={detail.hazards}
 *   onSelectHazard={(hazard) => navigate(`/safety-files/${slug}/hazards/${hazard.id}`)}
 * />
 * ```
 */

import { Group, Stack } from "@mantine/core";

import BaseCard from "@/components/base-card/BaseCard";
import FormattedDate from "@/components/data/Date";
import { IconAlertCircle } from "@/components/icons/appIcons";
import { PageStateMessage } from "@/components/page-message";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { BodyText, BodyTextBold, Heading, VersionReference } from "@/components/typography";
import { hasNarrative, type DocumentReading, type Hazard, type Mitigation } from "@/lib/safety";

import DocumentNodes from "./DocumentNodes";
import HazardStatusBadge from "./HazardStatusBadge";
import MitigationStatusBadge from "./MitigationStatusBadge";

export interface MitigationDetailProps {
  mitigation: Mitigation;
  /** The mitigation's narrative, as the detail route reads it */
  narrative: DocumentReading;
  /** The safety file's slug, for links in the narrative to the file's documents */
  slug: string;
  /** The file's hazards, so the ones this mitigation names can be shown */
  hazards: Hazard[];
  /**
   * The responsible person's name, when the server gives one, from their
   * account or the mitigation's history. Shown as "Name (address)"; without it, the address alone.
   */
  ownerName?: string | null;
  /**
   * Which version of the mitigation this is, such as "1", counted from its
   * history by the page. Shown with `reference` under the control type;
   * left out when not given.
   */
  version?: string;
  /** The full saved version of the file, shown short with the full form on hover */
  reference?: string;
  /** Show the mitigation's reference and title as a heading. Off where the page header shows them. */
  showTitle?: boolean;
  /** Called when a linked hazard's row is chosen, such as to open its page */
  onSelectHazard?: (hazard: Hazard) => void;
  /**
   * The reader was given this mitigation alone, as a member (ADR 0015), so
   * no hazards were sent. Their IDs are named, and nothing is called missing.
   */
  hazardsWithheld?: boolean;
  /**
   * The evidence section's heading. A member's page calls it "Evidence on
   * record", since the text may be anybody's, their own once a CSO verifies it.
   */
  evidenceHeading?: string;
  /** A line under the evidence heading, saying what the section is. Left out when not given. */
  evidenceNote?: string;
}

const hazardColumns: Column<Hazard>[] = [
  { header: "ID", render: (h) => h.id, accessor: (h) => h.id, width: "7.5rem" },
  { header: "Hazard", render: (h) => h.title, accessor: (h) => h.title },
  {
    header: "Status",
    render: (h) => (h.status ? <HazardStatusBadge status={h.status} /> : "Not recorded"),
    accessor: (h) => h.status,
    // Wide enough for "TRANSFERRED", as in `HazardTable`.
    width: "11rem",
  },
  { header: "Responsible person", render: (h) => h.owner || "Not recorded" },
];

export default function MitigationDetail({
  mitigation,
  narrative,
  slug,
  hazards,
  ownerName,
  version,
  reference,
  showTitle = true,
  onSelectHazard,
  hazardsWithheld = false,
  evidenceHeading = "Implementation and verification evidence",
  evidenceNote,
}: MitigationDetailProps) {
  const linked = mitigation.hazards.flatMap((id) => {
    const hazard = hazards.find((h) => h.id === id);
    return hazard ? [hazard] : [];
  });
  const missing = mitigation.hazards.filter((id) => !hazards.some((h) => h.id === id));

  return (
    <Stack gap="lg">
      {showTitle && (
        <Heading>
          {mitigation.id}: {mitigation.title}
        </Heading>
      )}
      <Stack gap="xs">
        <Group gap="sm">
          <BodyTextBold>Status:</BodyTextBold>
          {mitigation.status ? (
            <MitigationStatusBadge status={mitigation.status} />
          ) : (
            <BodyText>Not recorded</BodyText>
          )}
        </Group>
        <Group gap="sm">
          <BodyTextBold>Responsible person:</BodyTextBold>
          <BodyText>
            {!mitigation.owner
              ? "Not recorded"
              : ownerName
                ? `${ownerName} (${mitigation.owner})`
                : mitigation.owner}
          </BodyText>
        </Group>
        <Group gap="sm">
          <BodyTextBold>Control type:</BodyTextBold>
          <BodyText>{mitigation.control_type || "Not recorded"}</BodyText>
        </Group>
        {version && (
          <Group gap="sm">
            <BodyTextBold>Version:</BodyTextBold>
            <BodyText>
              {version}
              {reference && (
                <>
                  , reference <VersionReference reference={reference} />
                </>
              )}
            </BodyText>
          </Group>
        )}
        <Group gap="sm">
          <BodyTextBold>Created:</BodyTextBold>
          <BodyText>
            <FormattedDate date={mitigation.created} format="medium" />
          </BodyText>
        </Group>
        <Group gap="sm">
          <BodyTextBold>Updated:</BodyTextBold>
          <BodyText>
            <FormattedDate date={mitigation.updated} format="medium" />
          </BodyText>
        </Group>
      </Stack>

      <Stack gap="xs">
        <Heading>{evidenceHeading}</Heading>
        {evidenceNote && <BodyText>{evidenceNote}</BodyText>}
        <BodyText preserveLines>
          {mitigation.evidence.trim()
            ? mitigation.evidence
            : "No implementation evidence recorded. A proposed control is not evidence of risk reduction."}
        </BodyText>
      </Stack>

      <Stack gap="xs">
        <Heading>Linked hazards</Heading>
        {/* With every linked hazard unavailable, the line below stands alone:
            an empty table would say that none are recorded. */}
        {hazardsWithheld && (
          <BodyText>
            {mitigation.hazards.length > 0
              ? `Recorded against ${mitigation.hazards.join(", ")}.`
              : "No linked hazards recorded."}
          </BodyText>
        )}
        {!hazardsWithheld && (linked.length > 0 || missing.length === 0) && (
          <DataTable<Hazard>
            data={linked}
            columns={hazardColumns}
            getRowKey={(hazard) => hazard.id}
            onRowClick={onSelectHazard}
            label="Hazards this mitigation addresses"
            emptyMessage="No linked hazards recorded."
          />
        )}
        {!hazardsWithheld && missing.length > 0 && (
          <>
            <PageStateMessage
              role="alert"
              icon={<IconAlertCircle />}
              colour="alert"
              title="Linked hazard unavailable"
              description={`${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} recorded against this mitigation, but ${missing.length === 1 ? "its" : "their"} details were not supplied. The hazard links are incomplete in this view.`}
            />
            {/* The message shows under the page's title; this says which are missing here. */}
            <BodyText>Not available: {missing.join(", ")}.</BodyText>
          </>
        )}
      </Stack>

      {hasNarrative(narrative) && (
        <Stack component="section" aria-label="Recorded narrative" gap="xs">
          <Heading>Recorded narrative</Heading>
          {/* In a card, as on the hazard page, so the narrative's own headings
              stay apart from the page's. */}
          <BaseCard>
            <DocumentNodes document={narrative} slug={slug} what="narrative" />
          </BaseCard>
        </Stack>
      )}
    </Stack>
  );
}
