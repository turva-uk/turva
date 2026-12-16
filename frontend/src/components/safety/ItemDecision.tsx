/**
 * ItemDecision Component
 *
 * The CSO's decision on one item of a reading of a supplier's document,
 * beneath the item's comparison with its source (TH-010).
 *
 * **Every outstanding item takes the same three decisions** (layout rule
 * 15): add it to the hazard log as a new hazard, link it to hazards already
 * in the log, or leave it out with a reason. Adding opens a form for the
 * hazard, through `onPromote`. For a row Turva read, the form holds the
 * supplier's words for the CSO to check and correct, and the scores are
 * left for the CSO: the supplier's are never carried over. **For an item
 * Turva could not read, nothing is copied**: the form starts empty and the
 * item is linked to the hazard as evidence, which the choice says before
 * it is made.
 *
 * **A decided item** shows its decision, and the team can revoke it with a
 * reason. Revoking never deletes a hazard. An item added to the log can
 * give another hazard, for a row that holds two.
 *
 * Someone outside the file's team sees the decision, or that there is none
 * yet, and no controls. The draft lives here, so a refused save keeps it
 * while the page says why.
 *
 * The draft stays editable while a decision is sent. `onDraftChange` tells
 * the page, on every change, whether there is a draft at all: a choice, a
 * hazard or a reason. The page guards leaving with it, through
 * `useDirtyFormNavigation`. `readOnly` holds every button once a decision is
 * recorded, so the same draft is never sent twice.
 *
 * @example
 * ```tsx
 * <ItemDecision item={item} canDecide hazards={hazards} onDecide={save} onPromote={openForm} />
 * ```
 */

import { SimpleGrid, Stack } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import ActionCard from "@/components/action-card";
import BaseCard from "@/components/base-card/BaseCard";
import { ButtonPair } from "@/components/button";
import ActionCardButton from "@/components/button/ActionCardButton";
import { MultiSelectField, TextAreaField } from "@/components/form";
import RadioField from "@/components/form/RadioField";
import { IconPencil, IconTrianglePlus2 } from "@/components/icons/appIcons";
import { BodyText, Heading } from "@/components/typography";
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
   * The hazards already in the log, for a link, or null when they could not
   * be loaded. Null is never shown as an empty log.
   */
  hazards: HazardChoice[] | null;
  /** Sends a link, an exclusion or a revocation */
  onDecide: (input: DecisionInput) => void;
  /** Opens the form for a new hazard from this item */
  onPromote: () => void;
  /** A decision is being saved */
  saving?: boolean;
  /** A decision was recorded from this draft: nothing more is sent from it */
  readOnly?: boolean;
  /**
   * Called after every change with whether there is a draft: a choice, a
   * hazard or a reason, for a decision or for revoking one. Not called as it opens.
   */
  onDraftChange?: (changed: boolean) => void;
}

/**
 * Tells `report` whether `changed` holds, after every change to the draft
 * but not as it opens. `version` is the draft as a string, so a render that
 * changes nothing reports nothing. `report` may change on every render.
 */
function useReportDraft(
  changed: boolean,
  version: string,
  report?: (changed: boolean) => void,
) {
  const latest = useRef(report);
  const opened = useRef(true);

  useEffect(() => {
    latest.current = report;
  });

  useEffect(() => {
    if (opened.current) {
      opened.current = false;
      return;
    }

    latest.current?.(changed);
  }, [changed, version]);
}

type Choice = "promoted" | "linked" | "excluded";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "promoted", label: "Add it to the hazard log as a new hazard" },
  { value: "linked", label: "Link it to hazards already in the log" },
  { value: "excluded", label: "Leave it out, with a reason" },
];

/** Said under "Add it to the hazard log" for an item Turva could not read. */
export const NOTHING_COPIED =
  "Nothing is copied from this row. The new hazard starts empty, and this row is linked to it as evidence.";

/** The choices for one item: for one Turva could not read, saying nothing is copied. */
function choicesFor(unread: boolean): { value: Choice; label: string; description?: string }[] {
  return CHOICES.map((choice) =>
    unread && choice.value === "promoted" ? { ...choice, description: NOTHING_COPIED } : choice,
  );
}

const NO_LOG =
  "Turva could not load the hazard log, so there is nothing to choose from. Reload the page to try again.";

function hazardOptions(hazards: HazardChoice[] | null): { value: string; label: string }[] {
  return (hazards ?? []).map(({ id, title }) => ({ value: id, label: `${id}: ${title}` }));
}

function isChoice(value: string): value is Choice {
  return CHOICES.some((choice) => choice.value === value);
}

/**
 * Revoking a standing decision, behind a "Change this decision" button, so a
 * decided row does not open on a form that reads as if revoking had begun.
 * The button opens the reason and the revoke button; "Keep this decision"
 * closes them again and clears what was typed.
 */
function Revoke({
  item,
  onDecide,
  saving,
  readOnly,
  onDraftChange,
}: {
  item: string;
  onDecide: ItemDecisionProps["onDecide"];
  saving: boolean;
  readOnly: boolean;
  onDraftChange?: ItemDecisionProps["onDraftChange"];
}) {
  const [opened, setOpened] = useState(false);
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);

  useReportDraft(reason !== "", reason, onDraftChange);

  if (!opened) {
    return (
      <ActionCardButton
        label="Change this decision"
        onClick={() => setOpened(true)}
        disabled={readOnly}
      />
    );
  }

  return (
    <Stack gap="sm">
      <TextAreaField
        label="Why you are changing this decision"
        description="Revoking sends this row back to be decided again. The decision stays in the record with your reason."
        value={reason}
        onChange={(event) => {
          setReason(event.currentTarget.value);
          setMissing(false);
        }}
        error={missing ? "Say why you are changing this decision." : undefined}
        readOnly={readOnly}
        autoFocus
        autosize
        minRows={2}
      />
      <ButtonPair
        acceptLabel="Revoke this decision"
        acceptLoading={saving}
        acceptDisabled={saving || readOnly}
        onAccept={() => {
          if (saving || readOnly) return;
          if (!reason.trim()) {
            setMissing(true);
            return;
          }
          onDecide({ item, decision: "revoked", reason });
        }}
        cancelLabel="Keep this decision"
        cancelDisabled={saving || readOnly}
        onCancel={() => {
          setOpened(false);
          setReason("");
          setMissing(false);
        }}
      />
    </Stack>
  );
}

function Decide({
  item,
  unread,
  hazards,
  onDecide,
  onPromote,
  saving,
  readOnly,
  onDraftChange,
}: Pick<ItemDecisionProps, "hazards" | "onDecide" | "onPromote" | "onDraftChange"> & {
  item: string;
  unread: boolean;
  saving: boolean;
  readOnly: boolean;
}) {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [covering, setCovering] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  useReportDraft(
    choice !== null || covering.length > 0 || reason !== "",
    JSON.stringify([choice, covering, reason]),
    onDraftChange,
  );

  function record() {
    if (saving || readOnly) return;
    if (choice === "promoted") {
      onPromote();
      return;
    }
    if (choice === "linked") {
      if (!covering.length) {
        setProblem("Choose the hazards that cover this row.");
        return;
      }
      onDecide({ item, decision: "linked", hazards: covering });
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
        options={choicesFor(unread)}
        value={choice}
        onChange={(value) => {
          if (isChoice(value)) setChoice(value);
          setProblem(null);
        }}
        disabled={readOnly}
        error={choice === null && problem ? problem : undefined}
      />
      {choice === "linked" && (
        <MultiSelectField
          label="The hazards that cover it"
          data={hazardOptions(hazards)}
          value={covering}
          onChange={(value) => {
            setCovering(value);
            setProblem(null);
          }}
          placeholder={
            hazards === null
              ? "Not available"
              : hazards.length
                ? "Choose one or more hazards"
                : "The hazard log is empty"
          }
          error={hazards === null ? NO_LOG : (problem ?? undefined)}
          disabled={!hazards?.length}
          readOnly={readOnly}
          searchable
        />
      )}
      {choice === "excluded" && (
        <TextAreaField
          label={unread ? "Why it is left out" : "Why it does not apply to this deployment"}
          description={
            unread ? "For example, heading material from the page, not a hazard." : undefined
          }
          value={reason}
          onChange={(event) => {
            setReason(event.currentTarget.value);
            setProblem(null);
          }}
          error={problem ?? undefined}
          readOnly={readOnly}
          autosize
          minRows={3}
        />
      )}
      <ButtonPair
        acceptLabel={choice === "promoted" ? "Save hazard" : "Save this decision"}
        acceptLoading={saving}
        acceptDisabled={saving || readOnly}
        onAccept={record}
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
  readOnly = false,
  onDraftChange,
}: ItemDecisionProps) {
  function body() {
    if (standing) return <BodyText>{decisionText(standing)}</BodyText>;
    if (!canDecide) return <BodyText>Not yet decided.</BodyText>;
    if (!latest) {
      return (
        <BodyText>
          Not decided. A newer extraction of this document has been saved since this one, so its
          items are decided on the newer extraction.
        </BodyText>
      );
    }
    return (
      <Decide
        item={item.id}
        unread={!isCandidate(item)}
        hazards={hazards}
        onDecide={onDecide}
        onPromote={onPromote}
        saving={saving}
        readOnly={readOnly}
        onDraftChange={onDraftChange}
      />
    );
  }

  // What can be done with a standing decision, each in its own card inside it.
  // A row can hold more than one hazard, so a row added to the log can give another.
  const changeable = standing !== undefined && canDecide;
  const another = changeable && latest && standing.decision === "promoted";
  const anotherSubtitle = isCandidate(item)
    ? `A row can hold more than one hazard. Each hazard added from ${item.id} cites it as evidence.`
    : `A row can hold more than one hazard. ${NOTHING_COPIED}`;

  return (
    <BaseCard data-testid={`decision-${item.id}`}>
      <Stack gap="md">
        <Heading>Decision</Heading>
        {body()}
        {changeable && (
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            {another && (
              <ActionCard
                icon={<IconTrianglePlus2 />}
                title="Add another hazard"
                subtitle={anotherSubtitle}
                buttonLabel={`Add another hazard from ${item.id}`}
                onClick={onPromote}
                disabled={saving || readOnly}
                fullWidth
              />
            )}
            <ActionCard
              icon={<IconPencil />}
              title="Change the decision"
              subtitle={`Send ${item.id} back to be decided again, with your reason. Any hazard it added stays in the log.`}
              action={
                <Revoke
                  item={item.id}
                  onDecide={onDecide}
                  saving={saving}
                  readOnly={readOnly}
                  onDraftChange={onDraftChange}
                />
              }
              fullWidth
            />
          </SimpleGrid>
        )}
      </Stack>
    </BaseCard>
  );
}
