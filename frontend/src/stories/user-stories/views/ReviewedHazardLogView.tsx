/**
 * ReviewedHazardLogView
 *
 * A view made up for the journey's user story 10, "CSO reads over import
 * from DCB0129": the hazard log once every row of the supplier's table has
 * a decision, with the hazards the CSO added. Each level is the one
 * Turva's matrix gives from the CSO's own scores, never the supplier's.
 *
 * "Every row decided" is a statement about the review, not proof that
 * Turva found every hazard in the supplier's document, and the note says
 * so.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it saves nothing.
 */

import { Stack } from "@mantine/core";
import { IconCheck } from "@/components/icons/appIcons";
import { GuidanceNote } from "@/components/message-cards";
import HazardTable from "@/components/safety/HazardTable";
import { PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import { ADDED_HAZARDS, SAMPLE_SOURCE, LABEL_ROOM } from "./supplierHazardTable";

/** The decisions on the supplier's six rows. */
const DECIDED = { rows: 6, added: 4, leftOut: 1, acknowledged: 1 } as const;

export default function ReviewedHazardLogView() {
  const decided = DECIDED.added + DECIDED.leftOut + DECIDED.acknowledged;
  const summary = `${decided} of ${DECIDED.rows} rows decided: ${DECIDED.added} added, ${DECIDED.leftOut} left out, ${DECIDED.acknowledged} acknowledged.`;

  return (
    <Stack gap={LABEL_ROOM}>
      <PageHeader title="Hazards" />
      <HighlightAround label="Every row has a decision">
        <GuidanceNote
          icon={<IconCheck />}
          colour="success"
          title={`${SAMPLE_SOURCE.title} reviewed`}
          description={`${summary} Every row has a decision; that does not prove the supplier's document holds no other hazards.`}
        />
      </HighlightAround>

      <HighlightAround label="The hazards you added">
        <HazardTable hazards={ADDED_HAZARDS} label="Hazard log" />
      </HighlightAround>
    </Stack>
  );
}
