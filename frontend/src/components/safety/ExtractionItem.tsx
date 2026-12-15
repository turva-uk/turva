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
 * works out from them as a number alone, labelled as the supplier's and
 * for comparison only: the CSO scores a hazard for this deployment when
 * adding it.
 *
 * **Content Turva could not read** says why, where it is, and what text
 * Turva could see, so it is checked by hand rather than passed over.
 *
 * Everything about one item is in one card, so in a list it is plain which
 * parts belong to which hazard. Given `titled`, the card opens with the
 * item's own heading and where it sits, and its parts are subheadings;
 * without it, as on an item's own page under its title, the parts are
 * headings.
 *
 * The level comes from `previewAssessment`, as `HazardForm`'s does, never
 * from a matrix in the browser (TH-008).
 *
 * @example
 * ```tsx
 * <ExtractionItem item={extraction.candidates[0]} headers={extraction.table.headers} />
 * ```
 */

import { Badge, Box, Stack } from "@mantine/core";
import type { ReactNode } from "react";
import BaseCard from "@/components/base-card/BaseCard";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import { GuidanceNote } from "@/components/message-cards";
import { badgeColours, BADGE_VARIANT } from "@/components/badge/badgeColours";
import AppTooltip from "@/components/tooltip/AppTooltip";
import { DataTable } from "@/components/tables";
import type { Column } from "@/components/tables/DataTable";
import {
  BodyText,
  BodyTextBold,
  FieldDescription,
  Heading,
  ErrorMessage,
  Subheading,
} from "@/components/typography";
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
import {
  isCandidate,
  itemTitle,
  locationText,
  UNREADABLE_REASON,
  unreadScore,
  type ExtractionItemData,
  supplierRisk,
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
  /**
   * Opens the card with the item's own heading and where it sits, and makes
   * its parts subheadings, for a list of items. Leave it out on a page whose
   * title already names the item.
   */
  titled?: boolean;
}

/** The card's own heading, and where in the supplier's document the item sits. */
function ItemHeading({ item }: { item: ExtractionItemData }) {
  return (
    <Stack gap="xs">
      <Heading>{itemTitle(item)}</Heading>
      <FieldDescription>{locationText(item.location)}</FieldDescription>
    </Stack>
  );
}

/** One text field of a row, as Turva read it. The scores are shown apart, with badges. */
type Field = { key: ExtractionField; label: string; value: string };

/**
 * One line of the comparison: a field, the supplier's cell it is read from,
 * and Turva's copy, so the two can be checked across one line.
 */
type Compared = {
  key: string;
  label: string;
  /** The supplier's heading and cell, or null when no column was chosen */
  source: { heading: string; cell: string } | null;
  /** Turva's extraction of the cell, or null for a supplier column no field reads */
  read: Field | null;
};

/** A badge, in sentence case, saying why Turva holds no value, such as "Not set". */
export function NotReadBadge({ children, reason }: { children: string; reason?: string }) {
  if (!reason) {
    return (
      <Badge
        color={badgeColours.alert.bg}
        c={badgeColours.alert.text}
        variant={BADGE_VARIANT}
        tt="none"
      >
        {children}
      </Badge>
    );
  }

  // With a reason: a tooltip on hover or keyboard focus, and the reason in
  // the badge's name, so a screen reader hears it too.
  return (
    <AppTooltip label={reason}>
      <Badge
        color={badgeColours.alert.bg}
        c={badgeColours.alert.text}
        variant={BADGE_VARIANT}
        tt="none"
        role="img"
        aria-label={`${children}. ${reason}`}
        tabIndex={0}
        className="mantine-focus-auto"
      >
        {children}
      </Badge>
    </AppTooltip>
  );
}

/** Why the overall risk cannot be read, for its badge's tooltip. */
const NO_OVERALL_RISK =
  "The overall risk is worked out only from a severity and a likelihood from 1 to 5. One or both could not be read, so no score has been assumed.";

/** Why one of the supplier's scores was not read, for its badge's tooltip. */
function whyNotRead(
  which: "severity" | "likelihood",
  unread: string,
  source: Compared["source"],
): string {
  if (unread === "Not set") return `No column was chosen for the ${which}.`;
  if (unread === "Empty") return `The supplier's ${which} cell is empty.`;
  if (source?.cell.trim()) {
    return `The supplier's cell says "${source.cell.trim()}", which is not a whole number from 1 to 5.`;
  }

  return `The supplier's ${which} is not a whole number from 1 to 5.`;
}

/**
 * A score as a badge beside the others: a score Turva read from the
 * supplier's cell, or one of a hazard's own scores.
 */
export function ScoreBadge({ children }: { children: string }) {
  return (
    <Badge color={badgeColours.score.bg} c={badgeColours.score.text} variant={BADGE_VARIANT}>
      {children}
    </Badge>
  );
}

/**
 * A list of scores, one line each, as a description list whose grid lines
 * up every line's badge on one edge. The supplier's scores and a hazard's
 * own scores both use it, so scores look the same wherever they are shown.
 */
export function ScoreList({ children }: { children: ReactNode }) {
  return <dl className={classes.scores}>{children}</dl>;
}

/**
 * One line of a `ScoreList`: the label as the term and its badge as the
 * value, so a screen reader hears the pair.
 */
export function ScoreRow({
  label,
  testId,
  children,
}: {
  label: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <div className={classes.scoreRow} data-testid={testId}>
      <dt>
        <BodyTextBold>{label}</BodyTextBold>
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * One of the supplier's scores on one line, as a badge: the number Turva
 * read, or why it read none. The supplier's own cell is highlighted in the
 * document below, to check it against.
 */
function ScoreLine({
  item,
  which,
  label,
  source,
}: {
  item: ExtractionCandidate;
  which: "severity" | "likelihood";
  label: string;
  /** The supplier's cell the score was read from, to say why one was not */
  source: Compared["source"];
}) {
  const unread = unreadScore(item, which);
  const score = item.supplier_assessment[which];

  let badge: ReactNode;
  if (unread !== null) {
    badge = <NotReadBadge reason={whyNotRead(which, unread, source)}>{unread}</NotReadBadge>;
  } else if (isRiskScore(score)) {
    badge = <ScoreBadge>{String(score)}</ScoreBadge>;
  } else {
    // Never shown like a real score: it is why no overall risk is worked out.
    badge = (
      <NotReadBadge
        reason={`Scores run from 1 to 5, so ${score} is not used and no overall risk is worked out.`}
      >{`${score}: not 1 to 5`}</NotReadBadge>
    );
  }

  return (
    <ScoreRow label={label} testId={`supplier-score-${which}`}>
      {badge}
    </ScoreRow>
  );
}

const comparedColumns: Column<Compared>[] = [
  {
    header: "Field",
    render: (row) => <span className={classes.label}>{row.label}</span>,
    width: "11rem",
  },
  {
    header: "Supplier's data",
    render: (row) =>
      row.source ? (
        <BodyText preserveLines>{row.source.cell || "(empty)"}</BodyText>
      ) : (
        <BodyText>No column chosen</BodyText>
      ),
  },
  {
    header: "Turva's extraction",
    render: (row) =>
      row.read ? (
        <BodyText preserveLines>{row.read.value || "(empty)"}</BodyText>
      ) : (
        <BodyText>Not read into a field</BodyText>
      ),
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
  // The scores' columns are shown with the scores, so they are not "Not used" here.
  const used = new Set(
    [...fields.map((field) => field.key), "severity" as const, "likelihood" as const].map(
      (key) => columnMap[key],
    ),
  );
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
  ];
}

/**
 * The level the server gives the supplier's scores, once it has answered,
 * as a number alone, in the same badge as the scores. The guidance's hazard
 * log records the risk rating as a number; whether it is acceptable is
 * judged afterwards, against this deployment's own criteria, so neither the
 * level's words nor its acceptability colour belong on the supplier's row.
 */
function SupplierLevel({
  item,
  preview,
}: {
  item: ExtractionCandidate;
  preview: PreviewAssessment;
}) {
  const { severity, likelihood } = item.supplier_assessment;
  const level = useAssessmentPreview(scoreOf(severity), scoreOf(likelihood), preview);

  let shown: ReactNode;
  if (level.state === "ready") {
    shown = <ScoreBadge>{String(level.assessment.risk_level)}</ScoreBadge>;
  } else if (level.state === "failed") {
    shown = (
      // The red line for an error about one control, in place of the badge it stands for.
      // The preview failed after the page opened, so a screen reader breaks in to say so.
      <Box role="alert">
        <ErrorMessage>
          Risk level unavailable: it could not be worked out just now.
        </ErrorMessage>
      </Box>
    );
  } else if (level.state === "working") {
    shown = <BrandSpinner label={`Working out the risk level for ${item.id}`} size="2rem" />;
  } else {
    // The same badge as a score Turva could not read.
    shown = <NotReadBadge reason={NO_OVERALL_RISK}>Cannot read</NotReadBadge>;
  }

  return (
    <ScoreRow label="Overall risk:" testId={`supplier-level-${item.id}`}>
      {shown}
    </ScoreRow>
  );
}

/**
 * The supplier's scores for one row, as a list: each score as a badge, or
 * a badge saying why Turva has none, and the overall risk the server works
 * out from them. The reading pages and the add form both show it, so the
 * supplier's scores look the same wherever a CSO meets them.
 */
export function SupplierScoreList({
  item,
  headers,
  columnMap,
  preview,
  withRiskColumn = false,
}: {
  item: ExtractionCandidate;
  headers: string[];
  columnMap: ColumnMap;
  preview: PreviewAssessment;
  /**
   * Add the supplier's own risk column, when no field reads it, as a line
   * of the list. The reading pages show it in the row's table instead.
   */
  withRiskColumn?: boolean;
}) {
  const risk = withRiskColumn ? supplierRisk(item, headers, columnMap) : null;

  return (
    <>
      <ScoreList>
        <ScoreLine
          item={item}
          which="severity"
          label="Severity:"
          source={sourceOf(item, headers, columnMap.severity)}
        />
        <ScoreLine
          item={item}
          which="likelihood"
          label="Likelihood:"
          source={sourceOf(item, headers, columnMap.likelihood)}
        />
        {risk && (
          <ScoreRow label={`${risk.heading}:`} testId="supplier-risk-column">
            <BodyText>{risk.cell.trim() || "(empty)"}</BodyText>
          </ScoreRow>
        )}
        <SupplierLevel item={item} preview={preview} />
      </ScoreList>
    </>
  );
}

function CandidateComparison({
  item,
  headers,
  columnMap,
  preview,
  titled,
}: {
  item: ExtractionCandidate;
  headers: string[];
  columnMap: ColumnMap;
  preview: PreviewAssessment;
  titled: boolean;
}) {
  const PartTitle = titled ? Subheading : Heading;

  return (
    <BaseCard data-testid={`extraction-item-${item.id}`}>
      <Stack gap="lg">
        {titled && <ItemHeading item={item} />}

        <Stack gap="sm">
          <PartTitle>The supplier&apos;s data and Turva&apos;s extraction</PartTitle>
          {item.cells.length !== headers.length && (
            <GuidanceNote
              icon={<IconAlertTriangle />}
              colour="warning"
              title="Source row incomplete"
              description={`This row has ${item.cells.length} cells and the table has ${headers.length} headings. Check the row in the supplier's document.`}
            />
          )}
          <DataTable
            data={compare(item, headers, columnMap)}
            columns={comparedColumns}
            getRowKey={(row) => row.key}
            label="The supplier's data and Turva's extraction"
          />
        </Stack>

        <Stack gap="sm">
          <PartTitle>The supplier&apos;s scores</PartTitle>
          <SupplierScoreList
            item={item}
            headers={headers}
            columnMap={columnMap}
            preview={preview}
          />
        </Stack>
      </Stack>
    </BaseCard>
  );
}

function UnreadableDetail({ item, titled }: { item: UnreadableItem; titled: boolean }) {
  return (
    <BaseCard data-testid={`extraction-item-${item.id}`}>
      <Stack gap="sm">
        {/* A titled card already says it could not be read, and where. */}
        {titled ? <ItemHeading item={item} /> : <Heading>Turva could not read this</Heading>}
        <BodyText>{UNREADABLE_REASON[item.reason]}</BodyText>
        {!titled && <BodyText>Where: {locationText(item.location)}.</BodyText>}
        <Subheading>What could be seen</Subheading>
        <BodyText preserveLines>{item.excerpt.trim() ? item.excerpt : "No text."}</BodyText>
      </Stack>
    </BaseCard>
  );
}

export default function ExtractionItem({
  item,
  headers,
  columnMap,
  previewAssessment = askTheServer,
  titled = false,
}: ExtractionItemProps) {
  if (isCandidate(item)) {
    return (
      <CandidateComparison
        item={item}
        headers={headers}
        columnMap={columnMap}
        preview={previewAssessment}
        titled={titled}
      />
    );
  }

  return <UnreadableDetail item={item} titled={titled} />;
}
