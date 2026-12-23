/**
 * HazardDetail Component
 *
 * One hazard in full: its cause, effect and harm; its risk before and
 * after mitigation, each with the severity and likelihood and the level
 * the server derived from them; the mitigations it relies on; the
 * justification for its residual risk; and its own notes. A hazard whose
 * residual level blocks go-live says so at the top.
 *
 * Each assessment is a `HazardScores` card, with its scores as badges. The
 * score's words, such as "Major", come from `hazard-options/` when
 * `options` is given; without it, each score is its number alone.
 *
 * Status and the responsible person come first, then the cause, effect and
 * harm, the two assessments one above the other, and the justification for
 * the residual risk. The mitigations it relies on are a table, each row
 * opening that mitigation's own page, where its evidence is. Last is the
 * hazard's own narrative, drawn by `DocumentNodes` from the reading the
 * server proved its save with, so the page shows what the save checked
 * (see `SAFETY.md`).
 */

import { Group, Stack } from "@mantine/core";
import type { ReactElement, ReactNode } from "react";

import BaseCard from "@/components/base-card/BaseCard";
import FormattedDate from "@/components/data/Date";
import { IconAlertCircle } from "@/components/icons/appIcons";
import { ResultMessage } from "@/components/message-cards";
import { PageStateMessage } from "@/components/page-message";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import {
  BodyText,
  BodyTextBold,
  FieldDescription,
  Heading,
  VersionReference,
} from "@/components/typography";
import {
  raisedScores,
  hasNarrative,
  type DocumentReading,
  type Hazard,
  type HazardOptions,
  type Mitigation,
  type SupplierReference,
} from "@/lib/safety";

import DocumentNodes from "./DocumentNodes";
import HazardScores from "./HazardScores";
import HazardStatusBadge from "./HazardStatusBadge";

/** One of the hazard's own descriptions, as a section with its own heading. */
function Field({ label, text }: { label: string; text: string }) {
  return (
    <Stack component="section" aria-label={label} gap="xs">
      <Heading>{label}</Heading>
      <BodyText preserveLines>{text.trim() ? text : "Not recorded."}</BodyText>
    </Stack>
  );
}

export interface HazardDetailProps {
  hazard: Hazard;
  /** The hazard's narrative, as the detail route reads it */
  narrative: DocumentReading;
  /** The safety file's slug, for links in the narrative to the file's documents */
  slug: string;
  /** The file's mitigations, so the ones this hazard names can be shown */
  mitigations: Mitigation[];
  /** What `hazard-options/` serves, to put words to each score */
  options?: HazardOptions;
  /**
   * The responsible person's name, when the server could match it to an
   * account. Shown as "Name (address)"; without it, the address alone.
   */
  ownerName?: string | null;
  /**
   * Which version of the hazard this is, such as "1", counted from its
   * history by the page. Shown with `reference` under the responsible
   * person; left out when not given.
   */
  version?: string;
  /** The full saved version of the file, shown short with the full form on hover */
  reference?: string;
  /** Show the hazard's reference and title as a heading. Off where the page header shows them. */
  showTitle?: boolean;
  /** Called when a linked mitigation's row is chosen, such as to open its page */
  onSelectMitigation?: (mitigation: Mitigation) => void;
  /** Shown under the "Linked mitigations" heading, such as an icon to record one */
  mitigationAction?: ReactNode;
  /**
   * Drawn in place of the linked mitigations table, and of
   * `mitigationAction`, when the hazard records no mitigations at all:
   * usually an `ActionCard` to record the first. Pass it only to someone
   * who may record one.
   */
  mitigationEmptyAction?: ReactElement;
  /** Called when a supplier item's row is chosen, such as to open it beside its source */
  onSelectSource?: (reference: SupplierReference) => void;
}

const sourceColumns: Column<SupplierReference>[] = [
  { header: "Supplier item", render: (reference) => reference.ref },
  {
    header: "Supplier's reference",
    render: (reference) => reference.supplier_id || "None",
    width: "13rem",
  },
];

const mitigationColumns: Column<Mitigation>[] = [
  { header: "ID", render: (m) => m.id, accessor: (m) => m.id, width: "7.5rem" },
  { header: "Mitigation", render: (m) => m.title, accessor: (m) => m.title },
  { header: "Control type", render: (m) => m.control_type, accessor: (m) => m.control_type },
  { header: "Status", render: (m) => m.status, accessor: (m) => m.status, width: "10rem" },
  { header: "Responsible person", render: (m) => m.owner || "Not recorded" },
];

export default function HazardDetail({
  hazard,
  narrative,
  slug,
  mitigations,
  options,
  showTitle = true,
  ownerName,
  version,
  reference,
  onSelectMitigation,
  mitigationAction,
  mitigationEmptyAction,
  onSelectSource,
}: HazardDetailProps) {
  const linked = hazard.mitigations.flatMap((id) => {
    const mitigation = mitigations.find((m) => m.id === id);
    return mitigation ? [mitigation] : [];
  });
  const missing = hazard.mitigations.filter((id) => !mitigations.some((m) => m.id === id));
  // Only for a hazard with no mitigations recorded. One whose mitigations
  // were recorded but not supplied has incomplete evidence in this view,
  // not none, so it keeps its alerts. Its table shows only when it has a
  // row: an empty one would say "No linked mitigations recorded." beside
  // the line naming one that is recorded.
  const firstMitigation = hazard.mitigations.length === 0 ? mitigationEmptyAction : undefined;

  return (
    <Stack gap="lg">
      {showTitle && (
        <Heading>
          {hazard.id}: {hazard.title}
        </Heading>
      )}
      <Stack gap="xs">
        <Group gap="sm">
          <BodyTextBold>Status:</BodyTextBold>
          {hazard.status ? (
            <HazardStatusBadge status={hazard.status} />
          ) : (
            <BodyText>Not recorded</BodyText>
          )}
        </Group>
        <Group gap="sm">
          <BodyTextBold>Responsible person:</BodyTextBold>
          <BodyText>
            {!hazard.owner
              ? "Not recorded"
              : ownerName
                ? `${ownerName} (${hazard.owner})`
                : hazard.owner}
          </BodyText>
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
            <FormattedDate date={hazard.created} format="medium" />
          </BodyText>
        </Group>
        <Group gap="sm">
          <BodyTextBold>Updated:</BodyTextBold>
          <BodyText>
            <FormattedDate date={hazard.updated} format="medium" />
          </BodyText>
        </Group>
      </Stack>
      {hazard.requires_elimination &&
        (hazard.residual === null ? (
          <ResultMessage
            variant="warning"
            title="Residual risk not yet assessed"
            subtitle="Until it is assessed, this hazard counts as the highest risk and blocks go-live."
          />
        ) : (
          <ResultMessage
            variant="warning"
            title="Residual risk requires elimination"
            subtitle={`The derived residual risk level is ${hazard.residual.risk_level}. A closed or transferred status does not by itself reduce that assessment.`}
          />
        ))}
      {/* With the go-live warning, so both warnings about the whole hazard
          are read first, not below the score cards. */}
      {raisedScores(hazard.initial, hazard.residual).length > 0 && (
        <ResultMessage
          variant="warning"
          title="Residual risk higher than initial"
          subtitle="The residual assessment scores this hazard higher than the initial one. The risk justification below records why."
        />
      )}
      <Field label="Cause" text={hazard.cause} />
      <Field label="Effect on the care pathway" text={hazard.effect} />
      <Field label="Potential harm" text={hazard.harm} />
      {/* Extra room below the cards, so the next heading starts a new part. */}
      <Stack gap="lg" mb="sm">
        <HazardScores
          title="Initial hazard scores"
          assessment={hazard.initial}
          options={options}
        />
        <HazardScores
          title="Residual hazard scores"
          assessment={hazard.residual}
          options={options}
        />
      </Stack>

      <Stack component="section" aria-label="Risk justification" gap="xs">
        <Heading>Risk justification</Heading>
        <BodyText preserveLines>
          {hazard.justification.trim() ? hazard.justification : "Not recorded."}
        </BodyText>
      </Stack>

      <Stack component="section" aria-label="Linked mitigations" gap="xs">
        <Heading>Linked mitigations</Heading>
        {!firstMitigation && mitigationAction}
        {missing.map((id) => (
          <PageStateMessage
            key={id}
            role="alert"
            icon={<IconAlertCircle />}
            colour="alert"
            title="Linked mitigation unavailable"
            description={`${id} is recorded against this hazard, but its details were not supplied. The mitigation evidence is incomplete in this view.`}
          />
        ))}
        {/* The messages show under the page's title; this says which are missing here. */}
        {missing.length > 0 && <BodyText>Not available: {missing.join(", ")}.</BodyText>}
        {(linked.length > 0 || missing.length === 0) && (
          <DataTable<Mitigation>
            data={linked}
            columns={mitigationColumns}
            getRowKey={(mitigation) => mitigation.id}
            onRowClick={onSelectMitigation}
            label="Mitigations this hazard relies on"
            emptyMessage="No linked mitigations recorded."
            emptyAction={firstMitigation}
          />
        )}
      </Stack>

      {hazard.source && hazard.source.length > 0 && (
        <Stack component="section" aria-label="From a supplier's document" gap="xs">
          <Heading>From a supplier&apos;s document</Heading>
          <BodyText>
            The rows of a supplier&apos;s DCB0129 this hazard covers. Each was decided by a CSO,
            who checked this hazard&apos;s words and gave its scores.
          </BodyText>
          <DataTable<SupplierReference>
            data={hazard.source}
            columns={sourceColumns}
            getRowKey={(reference) => reference.ref}
            onRowClick={onSelectSource}
            label="Supplier items this hazard covers"
          />
          <FieldDescription>
            The supplier document (SRC), the reading of it (EXT) and the row (C) this hazard
            came from.
          </FieldDescription>
        </Stack>
      )}

      {hasNarrative(narrative) && (
        <Stack component="section" aria-label="Recorded narrative" gap="xs">
          <Heading>Recorded narrative</Heading>
          {/* The narrative in a card, so it reads as one contained document,
              apart from the page's own headings. */}
          <BaseCard>
            <DocumentNodes document={narrative} slug={slug} what="narrative" />
          </BaseCard>
        </Stack>
      )}
    </Stack>
  );
}
