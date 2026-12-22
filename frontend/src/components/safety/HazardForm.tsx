/**
 * HazardForm Component
 *
 * Add or change one hazard: its title, status and responsible person, chosen
 * from the file's clinical safety team; its cause,
 * effect and harm; a severity and likelihood before and after
 * mitigation; the justification for its residual risk; and its narrative,
 * edited part by part as a document is, in `NarrativeField`. A part the
 * editor cannot keep exactly is locked on its own (TH-001). The save sends
 * the narrative's parts, and Turva proves them before saving (ADR 0014).
 * The fields keep `HazardDetail`'s order.
 *
 * Each reminder sits where it is needed: what not to enter at the top, and
 * what saving does, with the opened version, beside the save button.
 *
 * Each pair of scores shows the level the server derives from it, asked
 * of `previewAssessment` as soon as a score is picked. The browser never
 * works a level out and never sends one: the server derives it again on
 * saving, and refuses a body that carries one (TH-008). A level is shown
 * only for the scores now chosen; while the answer is on its way, the
 * form says it is working the level out rather than showing an old one.
 *
 * Two of Turva's layout rules are checked here as well, so an officer
 * hears at once rather than after saving: a residual score may not
 * exceed its initial one, and a closed hazard needs a justification.
 *
 * After a save was refused because somebody saved first, the page reopens
 * the form on the newer version with `settlements` (#260). A field only
 * they changed shows who changed it; a field both changed is a
 * `FieldClash`, and the form will not save until each is chosen, nor
 * until each narrative part carried over is decided. A field both changed
 * shows only its choice, in the field's place, until the form is saved,
 * so what is saved is exactly the version chosen.
 *
 * Which mitigations a hazard relies on is not set here. Turva records it
 * on the mitigation, which names its hazards. The form says so when it is
 * given `linkedMitigations`.
 */

import { Button, Fieldset, Stack } from "@mantine/core";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import BaseCard from "@/components/base-card/BaseCard";
import ButtonPair from "@/components/button/ButtonPair";
import { SelectField, TextAreaField, TextField } from "@/components/form";
import { BrandSpinner } from "@/components/loading-spinner";
import { BodyText, BodyTextInline, ErrorMessage, Heading } from "@/components/typography";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import type { SavedChange } from "@/api/types";
import type { DocumentDraft, EditorIntegrityFailure } from "@/components/markdown-editor";
import {
  CHOOSE_WHICH_TO_KEEP,
  type DocumentConflict,
} from "@/components/markdown-editor/conflictEditing";
import { GuidanceNote, StateMessage } from "@/components/message-cards";
import {
  blankHazard,
  changedSinceText,
  hazardDraftFrom,
  hazardProblems,
  isUnassessed,
  needsResidual,
  raisedScores,
  isHazardStatus,
  isRiskScore,
  NEW_NARRATIVE,
  previewAssessment as askTheServer,
  type AssessmentDraft,
  type Hazard,
  type HazardDraft,
  type HazardFormField,
  type HazardInput,
  type HazardOptions,
  type NarrativeParts,
  type RiskScore,
  type Settlement,
} from "@/lib/safety";

import { NEWER_BESIDE_RECORD_SAVE } from "./documentSaveOutcome";
import FieldClash from "./FieldClash";
import { NotScoredBadge } from "./HazardScores";
import NarrativeField from "./NarrativeField";
import NewerVersionNote from "./NewerVersionNote";
import { narrativeSave } from "./narrativeSave";
import ResponsiblePersonField from "./ResponsiblePersonField";
import RiskScoreBadge from "./RiskScoreBadge";
import { useAssessmentPreview, type PreviewAssessment } from "./useAssessmentPreview";
import { useClashChoices } from "./useClashChoices";
import type { ResponsibleChoices } from "./useResponsiblePeople";

/** Each field's label on the form, for a clash and its message. */
const LABELS: Readonly<Record<HazardFormField, string>> = {
  title: "Hazard title",
  status: "Hazard status",
  owner: "Responsible person",
  cause: "Cause",
  effect: "Effect on the care pathway",
  harm: "Potential harm",
  initial: "Your initial assessment",
  residual: "Your residual assessment",
  justification: "Risk justification or closure reason",
};

/** "transferred" as "Transferred", for the status select. */
function statusLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function AssessmentFields({
  stage,
  value,
  options,
  preview,
  onChange,
  tried,
  readOnly,
  errors,
  optional = false,
  description,
}: {
  stage: "initial" | "residual";
  value: AssessmentDraft;
  options: HazardOptions;
  preview: PreviewAssessment;
  onChange: (value: AssessmentDraft) => void;
  tried: boolean;
  readOnly: boolean;
  /** The server's messages for this assessment's scores */
  errors: { severity?: string; likelihood?: string };
  /** Both boxes may be left empty, and cleared, as an open hazard's residual may (layout rule 14) */
  optional?: boolean;
  /** A line under the title saying when to fill the boxes in, shown only while they are optional */
  description?: string;
}) {
  const title = stage === "initial" ? "Your initial assessment" : "Your residual assessment";
  const level = useAssessmentPreview(value.severity, value.likelihood, preview);
  // An optional pair may be empty, but never half chosen.
  const started = value.severity !== null || value.likelihood !== null;
  // A chosen score is cleared by choosing it again, only where blank is
  // allowed. Not `clearable`: the pages rule bans its cross, and Mantine
  // hides the cross from the keyboard and from screen readers.
  const deselectable = optional && !readOnly;
  // An optional box says so in its placeholder, as the pages rule asks.
  const placeholder = optional ? "Not yet assessed" : "Select a score";

  function missing(which: "severity" | "likelihood"): string | undefined {
    if (!tried || value[which] !== null || (optional && !started)) return undefined;

    return optional
      ? `Choose a ${which} score too, or clear both to leave this assessment for later.`
      : `Choose a ${which} score.`;
  }

  function score(next: string | null): RiskScore | null {
    const number = Number(next);

    return isRiskScore(number) ? number : null;
  }

  return (
    <BaseCard>
      <Fieldset legend={<Heading>{title}</Heading>} variant="unstyled">
        <Stack gap="sm">
          {description && optional && <BodyText>{description}</BodyText>}
          <SelectField
            label={`Severity - ${stage}`}
            required={!optional}
            readOnly={readOnly}
            aria-readonly={readOnly}
            data={options.severity}
            value={value.severity === null ? null : String(value.severity)}
            placeholder={placeholder}
            error={errors.severity ?? missing("severity")}
            allowDeselect={deselectable}
            onChange={(next) => {
              const severity = score(next);
              // A deselect clears this score alone; the other is kept.
              if (severity || (deselectable && next === null)) onChange({ ...value, severity });
            }}
          />
          <SelectField
            label={`Likelihood - ${stage}`}
            required={!optional}
            readOnly={readOnly}
            aria-readonly={readOnly}
            data={options.likelihood}
            value={value.likelihood === null ? null : String(value.likelihood)}
            placeholder={placeholder}
            error={errors.likelihood ?? missing("likelihood")}
            allowDeselect={deselectable}
            onChange={(next) => {
              const likelihood = score(next);
              // A deselect clears this score alone; the other is kept.
              if (likelihood || (deselectable && next === null))
                onChange({ ...value, likelihood });
            }}
          />
          {level.state === "ready" && (
            <Stack gap={4}>
              <BodyText c="dimmed">Derived risk preview - not saved</BodyText>
              {/* The level alone: the scores are in the two boxes just above. */}
              <RiskScoreBadge assessment={level.assessment} />
            </Stack>
          )}
          {level.state === "none" && (
            <Stack gap={4} data-testid={`${stage}-not-scored`}>
              {optional && !started ? (
                <BodyText c="dimmed">Not yet assessed. No risk level is assumed.</BodyText>
              ) : (
                <BodyText c="dimmed">
                  Select both scores to see the derived risk. No low-risk value is assumed.
                </BodyText>
              )}
              {/* As on the hazard's page: a badge saying so, never a level's colour. */}
              <NotScoredBadge />
            </Stack>
          )}
          {level.state === "working" && (
            <BrandSpinner label={`Working out the ${stage} risk level`} size="2rem" />
          )}
          {level.state === "failed" && (
            <ErrorMessage>
              Turva could not work out the risk level just now. It is worked out again when the
              hazard is saved.
            </ErrorMessage>
          )}
        </Stack>
      </Fieldset>
    </BaseCard>
  );
}

export interface HazardFormProps {
  /** Opened record/draft. Omit for a new hazard with no assumed scores. Key/remount deliberately to open another record/version. */
  initial?: Hazard | HazardDraft;
  /** What `hazard-options/` serves: the scores' words and the statuses */
  options: HazardOptions;
  /** Who the hazard may name as responsible, from `useResponsiblePeople` (#330) */
  responsible: ResponsibleChoices;
  /**
   * Asks the server for a pair's level. Defaults to `previewAssessment`
   * in `@/lib/safety`; stories and tests pass a stand-in.
   */
  previewAssessment?: PreviewAssessment;
  /**
   * Called on every press of Save that finds a problem, with how many
   * fields need attention: each field showing an error counts once, and so
   * does each narrative part still to tick or decide. Nothing is sent. The
   * page shows the count directly below its title, as
   * `useProblemsStatus` does, while each error shows beside its field.
   * `narrativeRefused` is true when the same press also called
   * `onNarrativeRefused`: that alert keeps the focus, with the count
   * beneath it.
   */
  onProblems?: (count: number, narrativeRefused: boolean) => void;
  /** Receives a complete write input. The caller owns errors, opened HEAD and navigation guards, and must keep saving=true until its request settles, including after a UI timeout. This component does not reset or navigate. A page guards the draft with `useDirtyFormNavigation`, fed by `onDraftChange`. */
  onSubmit: (hazard: HazardInput) => void;
  /**
   * Called on every change to the draft, with whether it now differs from
   * the one opened. Typing words and deleting them again leaves it
   * unchanged. Not called as the form opens.
   */
  onDraftChange?: (changed: boolean) => void;
  onCancel: () => void;
  /** Saving is under way */
  saving?: boolean;
  /** What the save said, if it failed */
  error?: string | null;
  /** Revokes editing without replacing the mounted draft. The server remains the authority. */
  readOnly?: boolean;
  /**
   * The page already says, above the form, why it is read-only, such as
   * after a save that left newer edits unsaved. The form's own read-only
   * note is then left out, so the person is not told twice.
   */
  readOnlyExplained?: boolean;
  /**
   * The server's messages for particular fields, by the name it gives
   * them: `title`, `owner`, `cause`, `initial.severity` and so on. Each
   * shows under its field.
   */
  fieldErrors?: Partial<Record<string, string>>;
  /** The cancel button's words. Defaults to "Cancel". */
  cancelLabel?: string;
  /** Which version of the hazard the form opened, such as "2". Leave out for a new hazard. */
  version?: string;
  /** The full reference of the safety file the form opened, shown shortened above the save button */
  reference?: string;
  /** The mitigations the recorded hazard relies on, which this form does not change. Leave out for a new hazard. */
  linkedMitigations?: readonly string[];
  /**
   * Read-only scores to compare with, shown just above the initial
   * assessment, such as the supplier's scores for a row being added
   * (ADR 0010). They are never copied into the form's own scores.
   */
  comparison?: ReactNode;
  /**
   * The narrative's parts, as Turva sent them with the hazard, or why it
   * cannot be edited. Leave out for a new hazard, which has none.
   */
  narrative?: NarrativeParts;
  /**
   * Called instead of `onSubmit` when Turva cannot prove the narrative's
   * save in the browser. The caller shows why, directly below the title.
   */
  onNarrativeRefused?: (failure: EditorIntegrityFailure) => void;
  /**
   * How each field was settled when the form reopened on a newer version
   * after a refused save. Leave out for a form opened as usual.
   */
  settlements?: readonly Settlement<HazardDraft, HazardFormField>[];
  /** The person's narrative parts carried over onto the newer narrative, to decide */
  narrativeConflict?: DocumentConflict;
  /** Somebody else changed the narrative, which the person did not: who, where Turva can say */
  narrativeChanged?: { by: SavedChange | null };
  /**
   * A check in the background found that somebody saved a newer version
   * of this record while the form is open. Said beside Save; the save is
   * still sent against the version opened.
   */
  newerVersionSaved?: boolean;
}

/**
 * Whether two drafts hold the same words and scores, field by field. The
 * narrative is compared as the Markdown its editor hands back.
 */
function sameHazardDraft(a: HazardDraft, b: HazardDraft): boolean {
  const words = [
    "title",
    "status",
    "owner",
    "cause",
    "effect",
    "harm",
    "justification",
    "body",
  ] as const;

  return (
    words.every((field) => a[field] === b[field]) &&
    (["initial", "residual"] as const).every(
      (which) =>
        a[which].severity === b[which].severity && a[which].likelihood === b[which].likelihood,
    )
  );
}

type OpenedHazard =
  { value: HazardDraft; problem?: never } | { record: Hazard | HazardDraft; problem: string };

function openHazard(record: Hazard | HazardDraft | undefined): OpenedHazard {
  if (!record) return { value: blankHazard() };
  try {
    const value = "id" in record ? hazardDraftFrom(record) : record;
    if (!isHazardStatus(value.status))
      throw new Error(`Unsupported recorded status: ${String(value.status)}.`);
    for (const which of ["initial", "residual"] as const) {
      for (const score of ["severity", "likelihood"] as const) {
        if (value[which][score] !== null && !isRiskScore(value[which][score]))
          throw new Error(`Unsupported ${which} ${score}.`);
      }
    }
    return { value };
  } catch (error) {
    return {
      record,
      problem: error instanceof Error ? error.message : "Unsupported recorded assessment.",
    };
  }
}

export default function HazardForm(props: HazardFormProps) {
  const [opened] = useState(() => openHazard(props.initial));
  if (opened.problem !== undefined)
    return (
      <ReadOnlyHazard
        record={opened.record}
        reason={opened.problem}
        onCancel={props.onCancel}
        saving={props.saving}
      />
    );
  return <EditableHazardForm {...props} initial={opened.value} />;
}

function ReadOnlyHazard({
  record,
  reason,
  onCancel,
  saving,
}: {
  record: Hazard | HazardDraft;
  reason: string;
  onCancel: () => void;
  saving?: boolean;
}) {
  return (
    <Stack gap="md">
      {/* Shown as the record opens, so it takes no live role: it is standing guidance. */}
      <GuidanceNote
        icon={<IconAlertTriangle />}
        colour="warning"
        title="Read-only hazard"
        description={`${reason} Recorded values are retained below. This version of Turva cannot edit this record; no replacement status or score has been chosen.`}
      />
      <TextAreaField label="Hazard" value={record.title} readOnly autosize minRows={1} />
      <TextField label="Recorded status" value={record.status} readOnly />
      <TextField label="Responsible person" value={record.owner} readOnly />
      {"id" in record && (
        <BodyText>
          {record.id}. Created {record.created}; updated {record.updated}. Recorded mitigation
          references: {record.mitigations.join(", ") || "None"}.
        </BodyText>
      )}
      <TextAreaField label="Cause" value={record.cause} readOnly autosize />
      <TextAreaField label="Effect" value={record.effect} readOnly autosize />
      <TextAreaField label="Potential harm" value={record.harm} readOnly autosize />
      {(["initial", "residual"] as const).map((which) => {
        const scores = record[which];

        return (
          <TextField
            key={which}
            label={`Recorded ${which} assessment`}
            value={
              scores === null
                ? "Not yet assessed"
                : `Severity ${String(scores.severity)}, likelihood ${String(scores.likelihood)}`
            }
            readOnly
          />
        );
      })}
      {"id" in record &&
        (["initial", "residual"] as const).map((which) => (
          <TextAreaField
            key={`${which}-level`}
            label={`Recorded ${which} risk level`}
            value={(() => {
              const scores = record[which];

              return scores === null
                ? "Not yet assessed"
                : `${String(scores.risk_level)} - ${scores.risk_label}`;
            })()}
            readOnly
            autosize
            minRows={1}
          />
        ))}
      <TextAreaField
        label="Risk justification or closure reason"
        value={record.justification}
        readOnly
        autosize
      />
      <TextAreaField label="Additional narrative" value={record.body} readOnly autosize />
      <Button variant="outline" onClick={onCancel} disabled={saving}>
        Cancel
      </Button>
    </Stack>
  );
}

function EditableHazardForm({
  initial,
  options,
  responsible,
  previewAssessment = askTheServer,
  onSubmit,
  onDraftChange,
  onCancel,
  saving = false,
  error = null,
  readOnly = false,
  readOnlyExplained = false,
  fieldErrors = {},
  cancelLabel,
  version,
  reference,
  linkedMitigations,
  comparison,
  narrative = NEW_NARRATIVE,
  onNarrativeRefused,
  settlements = [],
  narrativeConflict,
  narrativeChanged,
  newerVersionSaved = false,
  onProblems,
}: Omit<HazardFormProps, "initial"> & { initial: HazardDraft }) {
  const [value, setValue] = useState<HazardDraft>(initial);
  // A stable setter for the responsible person, so a keystroke in another
  // field does not draw its slow select again.
  const setOwner = useCallback(
    (email: string) => {
      if (!readOnly) setValue((current) => ({ ...current, owner: email }));
    },
    [readOnly],
  );
  const [tried, setTried] = useState(false);
  const [narrativeDraft, setNarrativeDraft] = useState<DocumentDraft | null>(null);
  // The latest callback, so a page passing a new one on every render is not
  // told again because of it.
  const draftChanged = useRef(onDraftChange);
  // The narrative's first draft, which its editor hands back as it opens:
  // the narrative as it was, not a change.
  const openedNarrative = useRef<DocumentDraft | null>(null);

  useLayoutEffect(() => {
    draftChanged.current = onDraftChange;
  }, [onDraftChange]);

  // Told after every change, to the fields or to the narrative, never as the
  // form opens: the opened draft is the same object until the first change
  // replaces it, and the narrative's first draft is the one it opened with.
  useEffect(() => {
    if (narrativeDraft && !openedNarrative.current) openedNarrative.current = narrativeDraft;
    const narrativeEdited =
      narrativeDraft !== null && narrativeDraft !== openedNarrative.current;
    if (value === initial && !narrativeEdited) return;

    draftChanged.current?.(
      !sameHazardDraft(value, initial) || narrativeDraft?.changed === true,
    );
  }, [value, initial, narrativeDraft]);
  // A field both changed shows only its choice until the form is saved.
  const clashes = useClashChoices(settlements);
  const { choices } = clashes;

  // What stops a save. Each problem also shows beside its own field once
  // Save is pressed, worked out below.
  const problems = hazardProblems(value);
  // Each clash must be chosen, and each narrative part carried over
  // decided, before the form saves against the newer version.
  const unchosen = settlements.filter(
    (settlement) => settlement.kind === "clash" && !choices[settlement.field],
  );
  // A residual score above its initial one is shown on its box as soon as it is
  // chosen, until a justification says why (layout rule 6).
  const raised = raisedScores(value.initial, value.residual);

  // Layout rule 14: an open hazard may wait for its residual assessment; a
  // closed or transferred one may not. Said on both boxes as soon as the
  // status is chosen.
  const residualOptional = !needsResidual(value.status);
  const residualNeeded = !residualOptional && isUnassessed(value.residual);

  function raisedError(score: "severity" | "likelihood"): string | undefined {
    if (residualNeeded)
      return `Choose the residual ${score}. A ${value.status} hazard needs its residual risk assessed.`;
    if (!raised.includes(score) || value.justification.trim()) return undefined;

    return `Higher than your initial ${score}. Say why in the risk justification, or swap the scores if they are the wrong way round.`;
  }

  // What each field says once Save has been pressed, worked out here, so
  // the count the page shows is the number of fields showing an error.
  const justificationNeeded = value.status === "closed" || raised.length > 0;
  const missing: Partial<
    Record<"title" | "owner" | "cause" | "effect" | "harm" | "justification", string>
  > = {};
  if (!value.title.trim()) missing.title = "Give the hazard a title.";
  if (!value.owner.trim()) missing.owner = "Choose the person responsible for this hazard.";
  if (!value.cause.trim()) missing.cause = "Say what could cause this hazard.";
  if (!value.effect.trim()) missing.effect = "Say what happens to the care process.";
  if (!value.harm.trim()) missing.harm = "Say what harm could follow.";
  if (justificationNeeded && !value.justification.trim()) {
    missing.justification =
      value.status === "closed"
        ? "A closed hazard needs a justification. Hazards are never deleted, only closed with a reason."
        : "Say why the residual risk is higher than the initial risk.";
  }

  /** A field's error: the server's, or, once Save is pressed, what is missing. */
  function errorFor(field: keyof typeof missing): string | undefined {
    return fieldErrors[field] ?? (tried ? missing[field] : undefined);
  }

  /** How many score boxes show an error once Save is pressed. */
  function scoreProblems(): number {
    const residualStarted =
      value.residual.severity !== null || value.residual.likelihood !== null;
    let count = 0;

    for (const score of ["severity", "likelihood"] as const) {
      if (value.initial[score] === null) count += 1;

      const residualMissing =
        value.residual[score] === null && (!residualOptional || residualStarted);
      if (raisedError(score) !== undefined || residualMissing) count += 1;
    }

    return count;
  }

  const statuses = options.statuses.map((status) => ({
    value: status,
    label: statusLabel(status),
  }));

  function set<K extends keyof HazardDraft>(key: K, next: HazardDraft[K]) {
    if (readOnly) return;
    setValue((current) => ({ ...current, [key]: next }));
  }

  /** A value as a clash shows it: scores by their words, as the selects show them. */
  function shown(field: HazardFormField, recorded: HazardDraft[HazardFormField]): string {
    if (typeof recorded === "string")
      return field === "status" ? statusLabel(recorded) : recorded;
    if (isUnassessed(recorded)) return "Not yet assessed";

    const words = (scale: HazardOptions["severity"], score: number | null) =>
      score === null
        ? "not chosen"
        : (scale.find((each) => each.value === String(score))?.label ?? String(score));

    return `Severity ${words(options.severity, recorded.severity)}, likelihood ${words(options.likelihood, recorded.likelihood)}`;
  }

  /**
   * A field settled on reopening: who changed it, above the field, or a
   * clash to choose, in its place, with the field to edit if the person
   * chooses to edit their version.
   */
  function settled(field: HazardFormField, editor?: ReactNode): ReactNode {
    const settlement = settlements.find((each) => each.field === field);

    if (!settlement) return null;
    if (settlement.kind === "theirs")
      return <BodyText>{changedSinceText(LABELS[field], settlement.by)}</BodyText>;

    return (
      <FieldClash
        label={LABELS[field]}
        mine={shown(field, settlement.mine)}
        theirs={shown(field, settlement.theirs)}
        by={settlement.by}
        choice={choices[field] ?? null}
        readOnly={readOnly}
        editor={editor}
        error={tried && !choices[field] ? CHOOSE_WHICH_TO_KEEP : undefined}
        onChoose={(choice) =>
          clashes.choose(field, choice, settlement, value[field], (next) => set(field, next))
        }
      />
    );
  }

  /**
   * A field in its place on the form. A field both changed shows its clash
   * card until the form is saved, with the field inside it only once the
   * person chooses to edit their version. Any other shows who changed it,
   * if anyone, then the field.
   */
  function slot(field: HazardFormField, input: ReactNode): ReactNode {
    if (clashes.clashed(field)) return settled(field, input);

    return (
      <>
        {settled(field)}
        {input}
      </>
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (saving || readOnly) return;

    // The narrative is checked first, so an unticked part is shown beside
    // its box even while another field is missing. A save Turva cannot
    // prove is said directly below the title.
    const prepared = narrativeSave(narrative, narrativeDraft);
    if (prepared.kind === "refused") onNarrativeRefused?.(prepared.failure);

    const fields =
      Object.keys(missing).length +
      scoreProblems() +
      unchosen.length +
      (prepared.kind === "stop" ? prepared.count : 0);
    if (prepared.kind !== "send" || problems.length !== 0 || fields !== 0) {
      // Every problem shows beside its field; a problem that somehow has no
      // field still counts, so the page never says nothing.
      if (fields > 0 || prepared.kind !== "refused")
        onProblems?.(Math.max(fields, 1), prepared.kind === "refused");
      return;
    }

    const { severity: initialSeverity, likelihood: initialLikelihood } = value.initial;
    const { severity: residualSeverity, likelihood: residualLikelihood } = value.residual;
    if (!isRiskScore(initialSeverity) || !isRiskScore(initialLikelihood)) return;

    // Both residual boxes empty is an assessment not yet made, sent as null.
    let residual: HazardInput["residual"] = null;
    if (!isUnassessed(value.residual)) {
      if (!isRiskScore(residualSeverity) || !isRiskScore(residualLikelihood)) return;
      residual = { severity: residualSeverity, likelihood: residualLikelihood };
    }

    // Each field sent is named, so the stored narrative is never sent back:
    // only its parts are.
    onSubmit({
      title: value.title,
      status: value.status,
      owner: value.owner,
      cause: value.cause,
      effect: value.effect,
      harm: value.harm,
      justification: value.justification,
      initial: { severity: initialSeverity, likelihood: initialLikelihood },
      residual,
      ...(prepared.entries ? { narrative: prepared.entries } : {}),
    });
  }

  return (
    // Checked here rather than by the browser, so a press always reaches
    // `submit`, which shows each error beside its field and reports the count.
    <form onSubmit={submit} noValidate>
      <Stack gap="lg">
        {readOnly && !readOnlyExplained && (
          // Editing stops part way through, so a screen reader breaks in to say so.
          <GuidanceNote
            icon={<IconAlertTriangle />}
            colour="warning"
            title="Read-only draft"
            description="Editing is no longer available. Your opened draft is retained; no save is enabled."
            role="alert"
          />
        )}
        <GuidanceNote
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Do not enter patient data"
        />
        <Fieldset variant="unstyled" legend={<Heading>Hazard details</Heading>}>
          <Stack gap="lg">
            {slot(
              "title",
              <TextField
                label="Hazard title"
                required
                maxLength={200}
                readOnly={readOnly}
                value={value.title}
                onChange={(event) => set("title", event.currentTarget.value)}
                error={errorFor("title")}
              />,
            )}
            {slot(
              "status",
              <SelectField
                label="Hazard status"
                readOnly={readOnly}
                aria-readonly={readOnly}
                data={statuses}
                value={value.status}
                allowDeselect={false}
                onChange={(next) => {
                  if (next && isHazardStatus(next)) set("status", next);
                }}
                error={fieldErrors["status"]}
              />,
            )}
            {value.status !== "open" && (
              <StateMessage
                icon={<IconAlertTriangle />}
                colour="warning"
                title="Closing or transferring does not reduce risk"
                description="The assessment and history remain. Closing needs a reason; transferring does not record acceptance by another organisation."
              />
            )}
            {slot(
              "owner",
              <ResponsiblePersonField
                choices={responsible}
                value={value.owner}
                onChange={setOwner}
                readOnly={readOnly}
                error={errorFor("owner")}
              />,
            )}
            {slot(
              "cause",
              <TextAreaField
                label="Cause"
                required
                description="What could cause this hazard?"
                readOnly={readOnly}
                autosize
                minRows={3}
                value={value.cause}
                onChange={(event) => set("cause", event.currentTarget.value)}
                error={errorFor("cause")}
              />,
            )}
            {slot(
              "effect",
              <TextAreaField
                label="Effect on the care pathway"
                required
                description="What happens to the care process?"
                readOnly={readOnly}
                autosize
                minRows={3}
                value={value.effect}
                onChange={(event) => set("effect", event.currentTarget.value)}
                error={errorFor("effect")}
              />,
            )}
            {slot(
              "harm",
              <TextAreaField
                label="Potential harm"
                required
                description="What harm could follow for a patient or other person?"
                readOnly={readOnly}
                autosize
                minRows={3}
                value={value.harm}
                onChange={(event) => set("harm", event.currentTarget.value)}
                error={errorFor("harm")}
              />,
            )}
            {comparison}
            {slot(
              "initial",
              <AssessmentFields
                stage="initial"
                value={value.initial}
                options={options}
                preview={previewAssessment}
                onChange={(next) => set("initial", next)}
                tried={tried}
                readOnly={readOnly}
                errors={{
                  severity: fieldErrors["initial.severity"],
                  likelihood: fieldErrors["initial.likelihood"],
                }}
              />,
            )}
            {slot(
              "residual",
              <AssessmentFields
                stage="residual"
                value={value.residual}
                options={options}
                preview={previewAssessment}
                onChange={(next) => set("residual", next)}
                tried={tried}
                readOnly={readOnly}
                optional={residualOptional}
                description="Leave this blank until this hazard's mitigations are in place. It must be scored before the hazard is closed or transferred."
                errors={{
                  severity: fieldErrors["residual.severity"] ?? raisedError("severity"),
                  likelihood: fieldErrors["residual.likelihood"] ?? raisedError("likelihood"),
                }}
              />,
            )}
            {slot(
              "justification",
              <TextAreaField
                label="Risk justification or closure reason"
                required={value.status === "closed" || raised.length > 0}
                readOnly={readOnly}
                autosize
                minRows={3}
                value={value.justification}
                onChange={(event) => set("justification", event.currentTarget.value)}
                error={errorFor("justification")}
              />,
            )}
            {/* Edited part by part. A part the editor cannot keep exactly,
                such as one with a comment or an image, is locked on its own,
                and changed only by unlocking it and ticking that it was
                checked, so nothing is lost unseen (TH-001). */}
            {narrativeChanged && !narrativeConflict && (
              <BodyText>
                {changedSinceText("Additional narrative", narrativeChanged.by)}
              </BodyText>
            )}
            <NarrativeField
              parts={narrative}
              stored={value.body}
              readOnly={readOnly}
              onDraftChange={setNarrativeDraft}
              error={fieldErrors["narrative"]}
              conflict={narrativeConflict}
            />
          </Stack>
        </Fieldset>
        <Stack gap="xs">
          {linkedMitigations && (
            <BodyText>
              {linkedMitigations.length > 0
                ? `Linked mitigations (${linkedMitigations.join(", ")}) do not change here. Edit them on the mitigation's own page.`
                : "No mitigations are linked to this hazard. Link one on the mitigation's own page."}
            </BodyText>
          )}
          <BodyText>
            Saving records one version in your name and updates the hazard log. It is not
            approval to deploy.
          </BodyText>
          {(version || reference) && (
            <BodyText>
              {version && `Version: ${version}`}
              {reference && (
                <>
                  {version
                    ? ", reference "
                    : linkedMitigations
                      ? "Reference: "
                      : "Safety file reference: "}
                  <BodyTextInline title={`Saved version ${reference}`}>
                    {reference.slice(0, 8)}
                  </BodyTextInline>
                </>
              )}
            </BodyText>
          )}
        </Stack>
        {error && (
          <span role="alert">
            <ErrorMessage>{error}</ErrorMessage>
          </span>
        )}
        {!readOnly && (
          <NewerVersionNote
            message={newerVersionSaved ? NEWER_BESIDE_RECORD_SAVE : undefined}
          />
        )}
        <ButtonPair
          acceptLabel="Save hazard"
          acceptType="submit"
          acceptDisabled={readOnly}
          onCancel={onCancel}
          cancelLabel={cancelLabel}
          acceptLoading={saving}
          cancelDisabled={saving}
        />
      </Stack>
    </form>
  );
}
