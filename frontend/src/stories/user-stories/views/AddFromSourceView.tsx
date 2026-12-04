/**
 * AddFromSourceView
 *
 * A view made up for the journey's user story 10, "CSO reads over import
 * from DCB0129": the CSO adding a supplier's hazard to the hazard log, in
 * their own words. The cause, effect and harm start as copies of the
 * supplier's cells, for the CSO to keep or change.
 *
 * Severity and likelihood start empty. The supplier's scores are shown
 * beside them but never carried over, because whether the supplier's scale
 * means the same for this deployment is the CSO's judgement. The CSO
 * scores it, and Turva works the level out: no risk level is entered
 * (TH-008).
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it saves nothing. It is not `HazardForm`, which has no
 * place to show the supplier's scores.
 */

import { Fieldset, Stack } from "@mantine/core";
import BaseCard from "@/components/base-card/BaseCard";
import { SelectField, TextAreaField, TextField } from "@/components/form";
import {
  BodyText,
  BodyTextInline,
  FieldDescription,
  PageHeader,
} from "@/components/typography";
import { SAMPLE_HAZARD_OPTIONS } from "@/test/safetyFile";
import HighlightAround from "../HighlightAround";
import HighlightedButtonPair from "../HighlightedButtonPair";
import { candidateFrom, H01, H01_LOCAL_TITLE, LABEL_ROOM } from "./supplierHazardTable";

type AssessmentProps = {
  legend: string;
  stage: "initial" | "residual";
  /** What the supplier scored, shown and never carried over */
  supplier?: string;
};

/** A pair of empty scores, as a new hazard opens with. */
function EmptyAssessment({ legend, stage, supplier }: AssessmentProps) {
  return (
    <BaseCard>
      <Fieldset legend={<BodyTextInline bold>{legend}</BodyTextInline>} variant="unstyled">
        <Stack gap="sm">
          {supplier && <FieldDescription>{supplier}</FieldDescription>}
          <SelectField
            label={`Severity - ${stage}`}
            required
            data={SAMPLE_HAZARD_OPTIONS.severity}
            defaultValue={null}
            placeholder="Select a score"
          />
          <SelectField
            label={`Likelihood - ${stage}`}
            required
            data={SAMPLE_HAZARD_OPTIONS.likelihood}
            defaultValue={null}
            placeholder="Select a score"
          />
          <BodyText c="dimmed">
            Select both scores to see the derived risk. No low-risk value is assumed.
          </BodyText>
        </Stack>
      </Fieldset>
    </BaseCard>
  );
}

export default function AddFromSourceView() {
  const candidate = candidateFrom(H01);
  const supplierScores = `Supplier's assessment: severity ${candidate.supplierSeverity}, likelihood ${candidate.supplierLikelihood}. Not carried over.`;

  return (
    <Stack gap={LABEL_ROOM}>
      <PageHeader
        title="Add it to the hazard log"
        subtitle={`From ${candidate.ref} ${candidate.hazard}`}
      />
      <BodyText>
        Describe the hazard as it applies to this deployment. The supplier's own words stay with
        their row, and the new hazard links back to it.
      </BodyText>

      <HighlightAround label="1. Put the title in your words">
        <TextField
          label="Hazard title"
          required
          description={`The supplier calls it: ${candidate.hazard}.`}
          defaultValue={H01_LOCAL_TITLE}
        />
      </HighlightAround>
      <Stack gap="lg">
        <TextAreaField label="Cause" required autosize defaultValue={candidate.cause} />
        <TextAreaField
          label="Effect on the care pathway"
          required
          autosize
          defaultValue={candidate.effect}
        />
        <TextAreaField label="Potential harm" required autosize defaultValue={candidate.harm} />
      </Stack>

      <HighlightAround label="2. Score the risk before">
        <EmptyAssessment
          legend="Initial assessment"
          stage="initial"
          supplier={supplierScores}
        />
      </HighlightAround>
      <HighlightAround label="3. Score the risk after">
        <EmptyAssessment legend="Residual assessment" stage="residual" />
      </HighlightAround>
      <Stack gap="lg">
        <BodyText c="dimmed">
          Risk level is worked out by Turva from the scores you choose, and cannot be entered.
        </BodyText>
        <BodyText>
          Adding it records your decision and the new hazard together, in your name. It is not
          approval to deploy.
        </BodyText>
      </Stack>

      {/* The real ButtonPair, with the main button highlighted. Both do nothing. */}
      <HighlightedButtonPair acceptLabel="Add to hazard log" label="4. Press to add" />
    </Stack>
  );
}
