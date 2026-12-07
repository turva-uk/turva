/**
 * ExtractionItem Component
 *
 * One item of a reading of a supplier's document, for the CSO to check
 * against the supplier's own words (TH-010).
 *
 * **A row Turva read** shows the supplier's cells exactly as written,
 * each under its own heading, beside what Turva made of them, so a
 * dropped or changed word shows. The supplier's severity and likelihood
 * are shown as the supplier gave them, with the risk level the server
 * works out from them, labelled as the supplier's and for comparison
 * only: the CSO scores a hazard for this deployment when adding it.
 *
 * **Content Turva could not read** says why, where it is, and what text
 * Turva could see, so it is checked by hand rather than passed over.
 *
 * The level comes from `previewAssessment`, as `HazardForm`'s does, never
 * from a matrix in the browser (TH-008).
 *
 * @example
 * ```tsx
 * <ExtractionItem item={extraction.candidates[0]} headers={extraction.table.headers} />
 * ```
 */

import { Alert, Badge, Stack } from "@mantine/core";
import BaseCard from "@/components/base-card/BaseCard";
import { badgeColours, BADGE_VARIANT } from "@/components/badge/badgeColours";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import { BodyText, BodyTextBold, FieldDescription, Heading } from "@/components/typography";
import { BrandSpinner } from "@/components/loading-spinner";
import {
  isRiskScore,
  previewAssessment as askTheServer,
  type ColumnMap,
  type ExtractionCandidate,
  type ExtractionField,
  type RiskScore,
  type UnreadableItem,
} from "@/lib/safety";
import classes from "./ExtractionItem.module.css";
import RiskScoreBadge from "./RiskScoreBadge";
import {
  isCandidate,
  locationText,
  UNREADABLE_REASON,
  type ExtractionItemData,
} from "./extractionText";
import { useAssessmentPreview, type PreviewAssessment } from "./useAssessmentPreview";

export interface ExtractionItemProps {
  /** The row Turva read, or the content it could not */
  item: ExtractionItemData;
  /** The supplier's column headings, in the table's order */
  headers: string[];
  /** Which supplier column each field was read from, so each sits beside its cell */
  columnMap: ColumnMap;
  /**
   * Asks the server for the level of the supplier's scores. Defaults to
   * `previewAssessment` in `@/lib/safety`; stories and tests pass a stand-in.
   */
  previewAssessment?: PreviewAssessment;
}

/**
 * One field of a row, as Turva read it. `unread` is the badge shown where a
 * score would sit when Turva could not read one, such as "Not set".
 */
type Field = { key: ExtractionField; label: string; value: string; unread?: string };

/**
 * One line of the comparison: a field, the supplier's cell it is read from,
 * and Turva's copy, so the two can be checked across one line.
 */
type Compared = {
  key: string;
  label: string;
  /** The supplier's heading and cell, or null when no column was chosen */
  source: { heading: string; cell: string } | null;
  /** What Turva made of it, or null for a supplier column no field reads */
  read: Field | null;
};

/**
 * What each of the reader's problem codes means, as a badge in the score's
 * place: `severity_not_mapped` is "Not set", because no column was chosen.
 */
const UNREAD: Record<string, string> = {
  not_mapped: "Not set",
  missing: "Empty",
  not_integer: "Cannot read",
};

/** A score's row: its number, or a badge saying why it was not read. */
function scoreField(
  item: ExtractionCandidate,
  key: "severity" | "likelihood",
  label: string,
): Field {
  const score = item.supplier_assessment[key];

  if (score !== null) return { key, label, value: String(score) };

  const problem = item.problems.find((code) => code.startsWith(`${key}_`));
  const reason = problem ? UNREAD[problem.slice(key.length + 1)] : undefined;

  return { key, label, value: "", unread: reason ?? "Cannot read" };
}

/** Turva's copy of a field, or a badge in sentence case where it read none. */
function ReadValue({ field }: { field: Field }) {
  if (!field.unread) return <BodyText preserveLines>{field.value || "(empty)"}</BodyText>;

  return (
    <Badge
      color={badgeColours.alert.bg}
      c={badgeColours.alert.text}
      variant={BADGE_VARIANT}
      tt="none"
    >
      {field.unread}
    </Badge>
  );
}

const comparedColumns: Column<Compared>[] = [
  {
    header: "Field",
    render: (row) => <span className={classes.label}>{row.label}</span>,
    width: "11rem",
  },
  {
    header: "The supplier's cell",
    render: (row) =>
      row.source ? (
        <BodyText preserveLines>{row.source.cell || "(empty)"}</BodyText>
      ) : (
        <BodyText>No column chosen</BodyText>
      ),
  },
  {
    header: "What Turva made of it",
    render: (row) =>
      row.read ? <ReadValue field={row.read} /> : <BodyText>Not read into a field</BodyText>,
  },
];

function scoreOf(value: number | null): RiskScore | null {
  return value !== null && isRiskScore(value) ? value : null;
}

/** The supplier's heading and cell in one column, or null for none or a column the row lacks. */
function sourceOf(
  item: ExtractionCandidate,
  headers: string[],
  column: number | null,
): Compared["source"] {
  const width = Math.max(headers.length, item.cells.length);

  if (column === null || !Number.isInteger(column) || column < 0 || column >= width) {
    return null;
  }

  return { heading: headers[column] || `Column ${column + 1}`, cell: item.cells[column] ?? "" };
}

/**
 * Every field beside the supplier's cell it is read from, then any supplier
 * column no field reads, so every cell of the row stays in view (TH-010).
 */
function compare(
  item: ExtractionCandidate,
  headers: string[],
  columnMap: ColumnMap,
): Compared[] {
  const fields = asRead(item);
  const used = new Set(fields.map((field) => columnMap[field.key]));
  const width = Math.max(headers.length, item.cells.length);

  const rows: Compared[] = fields.map((field) => ({
    key: field.key,
    label: field.label,
    source: sourceOf(item, headers, columnMap[field.key]),
    read: field,
  }));

  for (let column = 0; column < width; column++) {
    if (!used.has(column)) {
      // The cell shows its text alone, so the label names the column
      const source = sourceOf(item, headers, column);
      rows.push({
        key: `unused-${column}`,
        label: `Not used: ${source?.heading ?? `Column ${column + 1}`}`,
        source,
        read: null,
      });
    }
  }

  return rows;
}

/** What Turva made of the row: copies of the cells it maps. */
function asRead(item: ExtractionCandidate): Field[] {
  return [
    { key: "supplier_id", label: "Supplier's reference", value: item.supplier_id },
    { key: "title", label: "Hazard name", value: item.title },
    { key: "cause", label: "Cause", value: item.cause },
    { key: "effect", label: "Effect", value: item.effect },
    { key: "harm", label: "Potential harm", value: item.harm },
    { key: "controls", label: "Supplier's controls", value: item.controls },
    scoreField(item, "severity", "Severity"),
    scoreField(item, "likelihood", "Likelihood"),
  ];
}

/** The level the server gives the supplier's scores, once it has answered. */
function SupplierLevel({
  item,
  preview,
}: {
  item: ExtractionCandidate;
  preview: PreviewAssessment;
}) {
  const { severity, likelihood } = item.supplier_assessment;
  const level = useAssessmentPreview(scoreOf(severity), scoreOf(likelihood), preview);

  if (level.state === "ready") return <RiskScoreBadge assessment={level.assessment} />;
  if (level.state === "failed") {
    return (
      <Alert role="alert" color="red" title="Risk level unavailable">
        Turva could not work out the risk level just now.
      </Alert>
    );
  }
  if (level.state === "working") {
    return <BrandSpinner label={`Working out the risk level for ${item.id}`} size="2rem" />;
  }
  return (
    <Alert role="alert" color="yellow" title="No risk level">
      The supplier&apos;s scores are missing or not 1 to 5, so Turva works out no level. No
      scores have been assumed.
    </Alert>
  );
}

function CandidateComparison({
  item,
  headers,
  columnMap,
  preview,
}: {
  item: ExtractionCandidate;
  headers: string[];
  columnMap: ColumnMap;
  preview: PreviewAssessment;
}) {
  return (
    <Stack gap="lg" data-testid={`extraction-item-${item.id}`}>
      <BaseCard>
        <Stack gap="sm">
          <Heading>The supplier&apos;s row and what Turva made of it</Heading>
          {item.cells.length !== headers.length && (
            <Alert role="alert" color="yellow" title="Source row incomplete">
              This row has {item.cells.length} cells and the table has {headers.length}{" "}
              headings. Check the row in the supplier&apos;s document.
            </Alert>
          )}
          <DataTable
            data={compare(item, headers, columnMap)}
            columns={comparedColumns}
            getRowKey={(row) => row.key}
            label="The supplier's row and what Turva made of it"
          />
        </Stack>
      </BaseCard>

      <BaseCard>
        <Stack gap="sm">
          <Heading>The supplier&apos;s scores</Heading>
          <BodyTextBold>Risk level worked out from the supplier&apos;s scores</BodyTextBold>
          <SupplierLevel item={item} preview={preview} />
          <FieldDescription>
            For comparison only. It is not this deployment&apos;s assessment: a hazard added
            from this row is scored by its CSO, and the supplier&apos;s scores are never carried
            over.
          </FieldDescription>
        </Stack>
      </BaseCard>
    </Stack>
  );
}

function UnreadableDetail({ item }: { item: UnreadableItem }) {
  return (
    <BaseCard data-testid={`extraction-item-${item.id}`}>
      <Stack gap="sm">
        <Heading>Turva could not read this</Heading>
        <BodyText>{UNREADABLE_REASON[item.reason]}</BodyText>
        <BodyText>Where: {locationText(item.location)}.</BodyText>
        <BodyTextBold>What Turva could see</BodyTextBold>
        <BodyText preserveLines>{item.excerpt.trim() ? item.excerpt : "No text."}</BodyText>
        <FieldDescription>
          Check this part of the supplier&apos;s document by hand. Nothing here has been added
          to the hazard log.
        </FieldDescription>
      </Stack>
    </BaseCard>
  );
}

export default function ExtractionItem({
  item,
  headers,
  columnMap,
  previewAssessment = askTheServer,
}: ExtractionItemProps) {
  if (isCandidate(item)) {
    return (
      <CandidateComparison
        item={item}
        headers={headers}
        columnMap={columnMap}
        preview={previewAssessment}
      />
    );
  }

  return <UnreadableDetail item={item} />;
}
