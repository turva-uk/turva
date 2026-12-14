/**
 * SupplierScores Component
 *
 * The supplier's own scores for one row of their hazard table, read only,
 * for a CSO to compare with while they score the hazard for this
 * deployment (ADR 0010, #227). It shows the same list of the supplier's
 * scores as the reading pages: severity and likelihood as Turva read them,
 * the supplier's own risk column when the table has one that no field
 * reads, and the risk level Turva's server works out from the supplier's
 * scores, labelled for comparison only.
 *
 * Nothing here is an input, and nothing is carried into the hazard: the
 * CSO's own scores are chosen in the form's empty boxes (rejected case 9).
 * The level comes from `previewAssessment`, never from a matrix in the
 * browser (TH-008).
 *
 * @example
 * ```tsx
 * <SupplierScores item={candidate} headers={table.headers} columnMap={columnMap} />
 * ```
 */

import { Stack } from "@mantine/core";
import BaseCard from "@/components/base-card/BaseCard";
import { FieldDescription, Heading } from "@/components/typography";
import {
  previewAssessment as askTheServer,
  type ColumnMap,
  type ExtractionCandidate,
} from "@/lib/safety";
import { SupplierScoreList } from "./ExtractionItem";
import type { PreviewAssessment } from "./useAssessmentPreview";

export interface SupplierScoresProps {
  /** The supplier's row being added to the hazard log */
  item: ExtractionCandidate;
  /** The supplier's column headings, in the table's order */
  headers: string[];
  /** Which supplier column each field was read from */
  columnMap: ColumnMap;
  /**
   * Asks the server for the level of the supplier's scores. Defaults to
   * `previewAssessment` in `@/lib/safety`; stories and tests pass a stand-in.
   */
  previewAssessment?: PreviewAssessment;
}

const TITLE = "The supplier's scores, for comparison";

export default function SupplierScores({
  item,
  headers,
  columnMap,
  previewAssessment = askTheServer,
}: SupplierScoresProps) {
  return (
    <BaseCard role="group" aria-label={TITLE} data-testid={`supplier-scores-${item.id}`}>
      <Stack gap="sm">
        <Heading>{TITLE}</Heading>
        <SupplierScoreList
          item={item}
          headers={headers}
          columnMap={columnMap}
          preview={previewAssessment}
          withRiskColumn
        />
        <FieldDescription>Read only and never copied into this hazard.</FieldDescription>
      </Stack>
    </BaseCard>
  );
}
