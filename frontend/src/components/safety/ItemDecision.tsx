/**
 * ItemDecision Component
 *
 * The CSO's decision on one item of a reading of a supplier's document,
 * beneath the item's comparison with its source (TH-010).
 *
 * **An outstanding row Turva read** can be added to the hazard log as a
 * new hazard, linked to a hazard already in the log, or left out with a
 * reason. Adding opens a form for the hazard in the CSO's own words and
 * scores, through `onPromote`: the supplier's scores are never carried
 * over. **An outstanding item Turva could not read** is acknowledged with a
 * note on what was checked, naming any hazards transcribed by hand from it.
 *
 * **A decided item** shows its decision, and the team can revoke it with a
 * reason. Revoking never deletes a hazard.
 *
 * Someone outside the file's team sees the decision, or that there is none
 * yet, and no controls. The draft lives here, so a refused save keeps it
 * while the page says why.
 *
 * @example
 * ```tsx
 * <ItemDecision item={item} canDecide hazards={hazards} onDecide={save} onPromote={openForm} />
 * ```
 */

import { Stack } from "@mantine/core";
import { useState } from "react";
import BaseCard from "@/components/base-card/BaseCard";
import { ButtonPair } from "@/components/button";
import { MultiSelectField, SelectField, TextAreaField } from "@/components/form";
import RadioField from "@/components/form/RadioField";
import { BodyText, FieldDescription, Heading } from "@/components/typography";
import type { DecisionEntry, DecisionInput } from "@/lib/safety";
import { decisionText, isCandidate, type ExtractionItemData } from "./extractionText";

/** A hazard already in the log, as a choice. */
export interface HazardChoice {
  id: string;
  title: string;
}

export interface ItemDecisionProps {
  /** The row Turva read, or the content it could not */
  item: ExtractionItemData;
  /** The item's standing decision, if it has one */
  standing?: DecisionEntry;
  /** Whether this person may decide: a current member of the file's team */
  canDecide: boolean;
  /** Whether this is the source's latest reading. Only that one is decided. */
  latest: boolean;
  /**
   * The hazards already in the log, for a link or an acknowledgement, or
   * null when they could not be loaded. Null is never shown as an empty log.
   */
  hazards: HazardChoice[] | null;
  /** Sends a link, an exclusion, an acknowledgement or a revocation */
  onDecide: (input: DecisionInput) => void;
  /** Opens the form for a new hazard in the CSO's own words */
  onPromote: () => void;
  /** A decision is being saved */
  saving?: boolean;
}

type Choice = "promoted" | "linked" | "excluded";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "promoted", label: "Add it to the hazard log as a new hazard" },
  { value: "linked", label: "Link it to a hazard already in the log" },
  { value: "excluded", label: "Leave it out, with a reason" },
];

const NO_LOG =
  "Turva could not load the hazard log, so there is nothing to choose from. Reload the page to try again.";

function hazardOptions(hazards: HazardChoice[] | null): { value: string; label: string }[] {
  return (hazards ?? []).map(({ id, title }) => ({ value: id, label: `${id}: ${title}` }));
}

function isChoice(value: string): value is Choice {
  return CHOICES.some((choice) => choice.value === value);
}

function Revoke({
  item,
  onDecide,
  saving,
}: {
  item: string;
  onDecide: ItemDecisionProps["onDecide"];
  saving: boolean;
}) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);

  return (
    <Stack gap="sm">
      <TextAreaField
        label="Why you are revoking it"
        description="The decision stays in the record with your reason. Any hazard it added stays in the log."
        value={reason}
        onChange={(event) => {
          setReason(event.currentTarget.value);
          setMissing(false);
        }}
        error={missing ? "Say why you are revoking this decision." : undefined}
        disabled={saving}
        autosize
        minRows={2}
      />
      <ButtonPair
        acceptLabel="Revoke this decision"
        acceptLoading={saving}
        acceptDisabled={saving}
        onAccept={() => {
          if (!reason.trim()) {
            setMissing(true);
            return;
          }
          onDecide({ item, decision: "revoked", reason });
        }}
      />
    </Stack>
  );
}

function DecideCandidate({
  item,
  hazards,
  onDecide,
  onPromote,
  saving,
}: Pick<ItemDecisionProps, "hazards" | "onDecide" | "onPromote"> & {
  item: string;
  saving: boolean;
}) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [hazard, setHazard] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function record() {
    if (choice === "promoted") {
      onPromote();
      return;
    }
    if (choice === "linked") {
      if (!hazard) {
        setProblem("Choose the hazard that covers this row.");
        return;
      }
      onDecide({ item, decision: "linked", hazard });
      return;
    }
    if (choice === "excluded") {
      if (!reason.trim()) {
        setProblem("Say why this row is left out.");
        return;
      }
      onDecide({ item, decision: "excluded", reason });
      return;
    }
    setProblem("Choose what happens to this row.");
  }

  return (
    <Stack gap="md">
      <RadioField
        label="What happens to this row"
        options={CHOICES}
        value={choice}
        onChange={(value) => {
          if (isChoice(value)) setChoice(value);
          setProblem(null);
        }}
        disabled={saving}
        error={choice === null && problem ? problem : undefined}
      />
      {choice === "promoted" && (
        <FieldDescription>
          You write the hazard in your own words and score it for this deployment. The
          supplier&apos;s scores are not carried over.
        </FieldDescription>
      )}
      {choice === "linked" && (
        <SelectField
          label="The hazard that covers it"
          data={hazardOptions(hazards)}
          value={hazard}
          onChange={(value) => {
            setHazard(value);
            setProblem(null);
          }}
          placeholder={
            hazards === null
              ? "Not available"
              : hazards.length
                ? "Choose a hazard"
                : "The hazard log is empty"
          }
          error={hazards === null ? NO_LOG : (problem ?? undefined)}
          disabled={saving || !hazards?.length}
          searchable
        />
      )}
      {choice === "excluded" && (
        <TextAreaField
          label="Why it does not apply to this deployment"
          value={reason}
          onChange={(event) => {
            setReason(event.currentTarget.value);
            setProblem(null);
          }}
          error={problem ?? undefined}
          disabled={saving}
          autosize
          minRows={3}
        />
      )}
      <ButtonPair
        acceptLabel={choice === "promoted" ? "Write the hazard" : "Record this decision"}
        acceptLoading={saving}
        acceptDisabled={saving}
        onAccept={record}
      />
    </Stack>
  );
}

function Acknowledge({
  item,
  hazards,
  onDecide,
  saving,
}: Pick<ItemDecisionProps, "hazards" | "onDecide"> & { item: string; saving: boolean }) {
  const [reason, setReason] = useState("");
  const [transcribed, setTranscribed] = useState<string[]>([]);
  const [missing, setMissing] = useState(false);

  return (
    <Stack gap="md">
      <TextAreaField
        label="What you checked in the supplier's document"
        description="Say what this part of the document holds, and whether any hazard in it is now in the log."
        value={reason}
        onChange={(event) => {
          setReason(event.currentTarget.value);
          setMissing(false);
        }}
        error={missing ? "Say what you checked before acknowledging it." : undefined}
        disabled={saving}
        autosize
        minRows={3}
      />
      <MultiSelectField
        label="Hazards you transcribed by hand from it"
        data={hazardOptions(hazards)}
        value={transcribed}
        onChange={setTranscribed}
        placeholder={hazards === null ? "Not available" : "None"}
        error={hazards === null ? NO_LOG : undefined}
        disabled={saving || hazards === null}
        searchable
      />
      <ButtonPair
        acceptLabel="Acknowledge it"
        acceptLoading={saving}
        acceptDisabled={saving}
        onAccept={() => {
          if (!reason.trim()) {
            setMissing(true);
            return;
          }
          onDecide({ item, decision: "acknowledged", reason, hazards: transcribed });
        }}
      />
    </Stack>
  );
}

export default function ItemDecision({
  item,
  standing,
  canDecide,
  latest,
  hazards,
  onDecide,
  onPromote,
  saving = false,
}: ItemDecisionProps) {
  function body() {
    if (standing) {
      return (
        <>
          <BodyText>{decisionText(standing)}</BodyText>
          {canDecide && <Revoke item={item.id} onDecide={onDecide} saving={saving} />}
        </>
      );
    }
    if (!canDecide) return <BodyText>Not yet decided.</BodyText>;
    if (!latest) {
      return (
        <BodyText>
          Not decided. The document has been read again since this reading, so its items are
          decided on the newer reading.
        </BodyText>
      );
    }
    if (isCandidate(item)) {
      return (
        <DecideCandidate
          item={item.id}
          hazards={hazards}
          onDecide={onDecide}
          onPromote={onPromote}
          saving={saving}
        />
      );
    }
    return <Acknowledge item={item.id} hazards={hazards} onDecide={onDecide} saving={saving} />;
  }

  return (
    <BaseCard data-testid={`decision-${item.id}`}>
      <Stack gap="md">
        <Heading>Decision</Heading>
        {body()}
      </Stack>
    </BaseCard>
  );
}
