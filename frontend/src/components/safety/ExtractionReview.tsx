/**
 * ExtractionReview Component
 *
 * What Turva read from a supplier's hazard table, for the CSO to check
 * before the reading is recorded: which column feeds which field, then
 * every row Turva read beside the supplier's own cells, and every part it
 * could not read, listed with the rest and never hidden (TH-010).
 *
 * **The column map is the CSO's to change.** One select per field says
 * which of the supplier's columns feeds it, or none, and each change is
 * read again by the server. Without `onColumnMapChange` the map is shown
 * as it was read, and cannot be changed.
 *
 * Each row's risk level is worked out by the server from the supplier's
 * own scores, through `previewAssessment`, and labelled as the
 * supplier's: it is never this deployment's assessment (TH-008).
 *
 * @example
 * ```tsx
 * <ExtractionReview extraction={preview.extraction} onColumnMapChange={readAgain} />
 * ```
 */

import { Alert, List, SimpleGrid, Stack } from "@mantine/core";
import BaseCard from "@/components/base-card/BaseCard";
import { IconAlertCircle } from "@/components/icons/appIcons";
import { GuidanceNote } from "@/components/message-cards";
import { BodyText, FieldDescription, Heading } from "@/components/typography";
import { SelectField } from "@/components/form";
import { DataTable } from "@/components/tables";
import {
  EXTRACTION_FIELDS,
  type ColumnMap,
  type Extraction,
  type ExtractionField,
} from "@/lib/safety";
import ExtractionItem from "./ExtractionItem";
import { itemsInOrder, itemTitle, locationText, readingSummary } from "./extractionText";
import type { PreviewAssessment } from "./useAssessmentPreview";

const FIELD_LABELS: Record<ExtractionField, string> = {
  supplier_id: "Supplier's reference",
  title: "Hazard name",
  cause: "Cause",
  effect: "Effect",
  harm: "Potential harm",
  controls: "Supplier's controls",
  severity: "Severity",
  likelihood: "Likelihood",
};

export interface ExtractionReviewProps {
  /** The reading, as the server returned it */
  extraction: Extraction;
  /**
   * Asks the server for a row's level. Defaults to `previewAssessment`
   * in `@/lib/safety`; stories and tests pass a stand-in.
   */
  previewAssessment?: PreviewAssessment;
  /** Called with the whole map when one field's column changes. Without it, the map is fixed. */
  onColumnMapChange?: (columnMap: ColumnMap) => void;
  /** Disables the controls while a request is in flight */
  disabled?: boolean;
}

/** The column a field is read from: a heading, none, or one the table does not have. */
function columnOf(
  extraction: Extraction,
  field: ExtractionField,
): number | null | "unsupported" {
  const column = extraction.column_map[field] ?? null;
  const headers = extraction.table.headers;

  if (column === null) return null;
  return Number.isInteger(column) && column >= 0 && column < headers.length
    ? column
    : "unsupported";
}

function headingOf(extraction: Extraction, column: number): string {
  return extraction.table.headers[column] || `Column ${column + 1}`;
}

function ColumnMapEditor({
  extraction,
  onColumnMapChange,
  disabled,
}: {
  extraction: Extraction;
  onColumnMapChange: (columnMap: ColumnMap) => void;
  disabled: boolean;
}) {
  // Each column feeds one field at most, so a field is offered none, its own
  // column, and only the columns no other field has taken.
  const optionsFor = (field: ExtractionField) => {
    const taken = new Set(
      EXTRACTION_FIELDS.filter((other) => other !== field).map((other) =>
        columnOf(extraction, other),
      ),
    );

    return [
      { value: "", label: "None" },
      ...extraction.table.headers.flatMap((_, index) =>
        taken.has(index) ? [] : [{ value: String(index), label: headingOf(extraction, index) }],
      ),
    ];
  };

  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }}>
      {EXTRACTION_FIELDS.map((field) => {
        const column = columnOf(extraction, field);
        const recorded = String(extraction.column_map[field]);
        const options = optionsFor(field);

        return (
          <SelectField
            key={field}
            label={FIELD_LABELS[field]}
            data={
              column === "unsupported"
                ? [
                    ...options,
                    {
                      value: "unsupported-mapping",
                      label: `Unsupported column: ${recorded}`,
                      disabled: true,
                    },
                  ]
                : options
            }
            value={
              column === "unsupported"
                ? "unsupported-mapping"
                : column === null
                  ? ""
                  : String(column)
            }
            error={
              column === "unsupported"
                ? `Recorded column ${recorded} is not in the supplier's table.`
                : undefined
            }
            allowDeselect={false}
            disabled={disabled}
            onChange={(value) => {
              if (value === "unsupported-mapping" || value === null) return;
              onColumnMapChange({
                ...extraction.column_map,
                [field]: value ? Number(value) : null,
              });
            }}
          />
        );
      })}
    </SimpleGrid>
  );
}

type MappedField = { field: ExtractionField; column: string };

function ColumnMapTable({ extraction }: { extraction: Extraction }) {
  const rows: MappedField[] = EXTRACTION_FIELDS.map((field) => {
    const column = columnOf(extraction, field);
    return {
      field,
      column:
        column === null
          ? "None"
          : column === "unsupported"
            ? `Unsupported column: ${String(extraction.column_map[field])}`
            : headingOf(extraction, column),
    };
  });

  return (
    <DataTable
      data={rows}
      columns={[
        { header: "Field", render: (row) => FIELD_LABELS[row.field] },
        { header: "Read from the supplier's column", render: (row) => row.column },
      ]}
      getRowKey={(row) => row.field}
      label="Which column is which"
    />
  );
}

export default function ExtractionReview({
  extraction,
  previewAssessment,
  onColumnMapChange,
  disabled = false,
}: ExtractionReviewProps) {
  const items = itemsInOrder(extraction);

  return (
    <Stack gap="lg">
      {/* All the page's guidance in one note: what was read, the check, and,
          where there is a reading to record, what recording does. */}
      <GuidanceNote
        icon={<IconAlertCircle />}
        title="Copies, not the original document"
        description={
          <List>
            {[
              readingSummary(extraction),
              "Check each against the document, because Turva may have missed a hazard.",
              ...(onColumnMapChange
                ? [
                    "Check which column is which, then record the reading. Nothing goes into the hazard log until you decide each row.",
                  ]
                : []),
            ].map((point) => (
              <List.Item key={point}>
                <BodyText>{point}</BodyText>
              </List.Item>
            ))}
          </List>
        }
      />
      {items.length === 0 && (
        <Alert role="alert" color="yellow" title="Nothing read">
          This reading has no rows. That does not show the document holds no hazards.
        </Alert>
      )}

      <BaseCard>
        <Stack gap="md">
          <Heading>Which column is which</Heading>
          {onColumnMapChange ? (
            <>
              <FieldDescription>
                Turva guessed these from the table&apos;s headings. Change any that are wrong,
                and Turva reads the table again; a field set to none is left empty.
              </FieldDescription>
              <ColumnMapEditor
                extraction={extraction}
                onColumnMapChange={onColumnMapChange}
                disabled={disabled}
              />
            </>
          ) : (
            <ColumnMapTable extraction={extraction} />
          )}
        </Stack>
      </BaseCard>

      {items.length > 0 && (
        <Stack gap="xs">
          <Heading>How each row copies across</Heading>
          <BodyText>
            Each card below is one hazard from the supplier&apos;s table, {items.length} in all.
            It shows how Turva copies that row, using the column choices above.
          </BodyText>
        </Stack>
      )}

      {items.map((item) => (
        <Stack key={item.id} gap="sm">
          <Heading>{itemTitle(item)}</Heading>
          <FieldDescription>{locationText(item.location)}</FieldDescription>
          <ExtractionItem
            item={item}
            headers={extraction.table.headers}
            columnMap={extraction.column_map}
            previewAssessment={previewAssessment}
          />
        </Stack>
      ))}
    </Stack>
  );
}
