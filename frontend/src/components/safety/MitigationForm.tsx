/**
 * MitigationForm Component
 *
 * Add or change one mitigation: its title, status, responsible person,
 * chosen from the file's clinical safety team, and control type; its implementation and verification evidence; the hazards
 * it addresses; and its narrative. The fields, and the version opened, keep
 * `MitigationDetail`'s order. The narrative is edited part by part, as in
 * `HazardForm`: a part the editor cannot keep exactly is locked on its own
 * (TH-001), and the save sends the narrative's parts for Turva to prove
 * (ADR 0014).
 *
 * Turva records the link between a hazard and a mitigation on the
 * mitigation, so this form names the hazards it addresses. Linking,
 * implementing, verifying or withdrawing a mitigation never changes a
 * hazard's severity or likelihood: the form says so, and nothing it hands
 * back carries a risk level (TH-008).
 *
 * It hands back a `MitigationInput` and nothing else. The version the page
 * opened goes to `addMitigation` or `updateMitigation` as `expected_head`,
 * so a stale form is refused rather than overwriting newer evidence.
 *
 * After a save was refused because somebody saved first, the page reopens
 * the form on the newer version with `settlements`, as `HazardForm` does
 * (#260): a field only they changed says who, a field both changed is a
 * `FieldClash` to choose, and the form will not save until each clash is
 * chosen and each narrative part carried over is decided. A field both
 * changed shows only its choice, in the field's place, until the form is
 * saved, so what is saved is exactly the version chosen.
 *
 * A record with a status or control type Turva does not know opens read
 * only, with the recorded values kept, rather than replacing them.
 *
 * @example
 * ```tsx
 * <MitigationForm
 *   initial={detail.mitigation}
 *   hazards={detail.hazards}
 *   options={options}
 *   narrative={detail.narrative}
 *   onSubmit={save}
 *   onCancel={back}
 * />
 * ```
 */

import { Box, Fieldset, Group, Stack } from "@mantine/core";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import ButtonPair from "@/components/button/ButtonPair";
import SecondaryButton from "@/components/button/SecondaryButton";
import { MultiSelectField, SelectField, TextAreaField, TextField } from "@/components/form";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import type { SavedChange } from "@/api/types";
import type { DocumentDraft, EditorIntegrityFailure } from "@/components/markdown-editor";
import {
  CHOOSE_WHICH_TO_KEEP,
  type DocumentConflict,
} from "@/components/markdown-editor/conflictEditing";
import { GuidanceNote, StateMessage } from "@/components/message-cards";
import { BodyText, BodyTextBold, BodyTextInline } from "@/components/typography";
import {
  blankMitigation,
  changedSinceText,
  completeMitigation,
  isControlType,
  isMitigationStatus,
  mitigationInputFrom,
  mitigationProblems,
  NEW_NARRATIVE,
  type Hazard,
  type Mitigation,
  type MitigationDraft,
  type MitigationFormField,
  type MitigationInput,
  type MitigationOptions,
  type NarrativeParts,
  type Settlement,
} from "@/lib/safety";

import { NEWER_BESIDE_RECORD_SAVE } from "./documentSaveOutcome";
import FieldClash from "./FieldClash";
import NarrativeField from "./NarrativeField";
import NewerVersionNote from "./NewerVersionNote";
import { narrativeSave } from "./narrativeSave";
import ResponsiblePersonField from "./ResponsiblePersonField";
import { useClashChoices } from "./useClashChoices";
import type { ResponsibleChoices } from "./useResponsiblePeople";

/** Each field's label on the form, for a clash and its message. */
const LABELS: Readonly<Record<MitigationFormField, string>> = {
  title: "Mitigation title",
  status: "Mitigation status",
  owner: "Responsible person",
  control_type: "Control type",
  hazards: "Linked hazards",
  evidence: "Implementation and verification evidence",
};

/** Said under the field when a save is tried with nobody chosen. */
const CHOOSE_OWNER = "Choose the person responsible for this mitigation.";

/** Whether two drafts hold the same words, choices and hazards, field by field. */
function sameMitigationDraft(a: MitigationDraft, b: MitigationDraft): boolean {
  const fields = ["title", "status", "owner", "control_type", "evidence", "body"] as const;

  return (
    fields.every((field) => a[field] === b[field]) &&
    a.hazards.length === b.hazards.length &&
    a.hazards.every((id, index) => id === b.hazards[index])
  );
}

/** "implemented" as "Implemented", for the selects. */
function capitalised(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export interface MitigationFormProps {
  /** The record or draft opened. Omit for a new mitigation. Key or remount to open another. */
  initial?: Mitigation | MitigationDraft;
  /** The file's hazards, for choosing the ones this mitigation addresses */
  hazards: Hazard[];
  /** What `mitigation-options/` serves: the statuses and control types */
  options: MitigationOptions;
  /** Who the mitigation may name as responsible, from `useResponsiblePeople` (#330) */
  responsible: ResponsibleChoices;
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
  /** Receives a complete write input. The caller owns the opened version, errors and navigation. A page guards the draft with `useDirtyFormNavigation`, fed by `onDraftChange`. */
  onSubmit: (mitigation: MitigationInput) => void;
  /**
   * Called on every change to the draft, with whether it now differs from
   * the one opened. Typing words and deleting them again leaves it
   * unchanged. Not called as the form opens.
   */
  onDraftChange?: (changed: boolean) => void;
  onCancel: () => void;
  /** Saving is under way */
  saving?: boolean;
  /** Revokes editing without replacing the draft. The server remains the authority. */
  readOnly?: boolean;
  /**
   * The page already says, above the form, why it is read-only, such as
   * after a save that left newer edits unsaved. The form's own read-only
   * note is then left out, so the person is not told twice.
   */
  readOnlyExplained?: boolean;
  /**
   * The server's messages for particular fields, by the name it gives
   * them: `title`, `owner`, `control_type`, `hazards` and so on. Each
   * shows under its field.
   */
  fieldErrors?: Partial<Record<string, string>>;
  /** The cancel button's words. Defaults to "Cancel". */
  cancelLabel?: string;
  /** Which version of the mitigation the form opened, such as "2". Leave out for a new one. */
  version?: string;
  /** The full reference of the safety file the form opened, shown short with the full form on hover */
  reference?: string;
  /**
   * The narrative's parts, as Turva sent them with the mitigation, or why
   * it cannot be edited. Leave out for a new mitigation, which has none.
   */
  narrative?: NarrativeParts;
  /**
   * Called instead of `onSubmit` when Turva cannot prove the narrative's
   * save in the browser. The caller shows why, directly below the title.
   */
  onNarrativeRefused?: (failure: EditorIntegrityFailure) => void;
  /** How each field was settled on reopening a newer version, as for `HazardForm` */
  settlements?: readonly Settlement<MitigationDraft, MitigationFormField>[];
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
 * The version the form opened, below the control type as `MitigationDetail`
 * has it. A new mitigation has no version yet, so it shows the safety
 * file's reference alone.
 */
function OpenedVersion({ version, reference }: { version?: string; reference?: string }) {
  if (!version && !reference) return null;

  return (
    <Group gap="sm">
      <BodyTextBold>{version ? "Version:" : "Safety file reference:"}</BodyTextBold>
      <BodyText>
        {version}
        {version && reference && ", reference "}
        {reference && (
          <BodyTextInline title={`Saved version ${reference}`}>
            {reference.slice(0, 8)}
          </BodyTextInline>
        )}
      </BodyText>
    </Group>
  );
}

type Opened =
  { value: MitigationDraft; problem?: never } | { record: Mitigation; problem: string };

function openMitigation(record: Mitigation | MitigationDraft | undefined): Opened {
  if (!record) return { value: blankMitigation() };
  if (!("id" in record)) return { value: record };

  try {
    return { value: mitigationInputFrom(record) };
  } catch (error) {
    return {
      record,
      problem: error instanceof Error ? error.message : "Unsupported recorded mitigation.",
    };
  }
}

export default function MitigationForm(props: MitigationFormProps) {
  const [opened] = useState(() => openMitigation(props.initial));

  if (opened.problem !== undefined) {
    return (
      <ReadOnlyMitigation
        record={opened.record}
        reason={opened.problem}
        onCancel={props.onCancel}
        version={props.version}
        reference={props.reference}
      />
    );
  }

  return <EditableMitigationForm {...props} initial={opened.value} />;
}

function ReadOnlyMitigation({
  record,
  reason,
  onCancel,
  version,
  reference,
}: {
  record: Mitigation;
  reason: string;
  onCancel: () => void;
  version?: string;
  reference?: string;
}) {
  return (
    <Stack gap="md">
      <Box role="alert">
        <StateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Read-only mitigation"
          description={`${reason} Recorded values are kept below. This version of Turva cannot edit this record, and has not chosen a replacement.`}
        />
      </Box>
      <TextField label="Mitigation title" value={record.title} readOnly />
      <TextField label="Recorded status" value={record.status} readOnly />
      <TextField label="Responsible person" value={record.owner} readOnly />
      <TextField label="Recorded control type" value={record.control_type} readOnly />
      <OpenedVersion version={version} reference={reference} />
      <TextAreaField
        label="Implementation and verification evidence"
        value={record.evidence}
        readOnly
        autosize
      />
      <TextField
        label="Linked hazards"
        value={record.hazards.join(", ") || "None recorded"}
        readOnly
      />
      <TextAreaField label="Additional narrative" value={record.body} readOnly autosize />
      <SecondaryButton onClick={onCancel}>Cancel</SecondaryButton>
    </Stack>
  );
}

function EditableMitigationForm({
  initial,
  hazards,
  options,
  responsible,
  onSubmit,
  onDraftChange,
  onCancel,
  saving = false,
  readOnly = false,
  readOnlyExplained = false,
  fieldErrors = {},
  cancelLabel,
  version,
  reference,
  narrative = NEW_NARRATIVE,
  onNarrativeRefused,
  settlements = [],
  narrativeConflict,
  narrativeChanged,
  newerVersionSaved = false,
  onProblems,
}: Omit<MitigationFormProps, "initial"> & { initial: MitigationDraft }) {
  const [value, setValue] = useState<MitigationDraft>(initial);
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
      !sameMitigationDraft(value, initial) || narrativeDraft?.changed === true,
    );
  }, [value, initial, narrativeDraft]);
  // A field both changed shows only its choice until the form is saved.
  const clashes = useClashChoices(settlements);
  const { choices } = clashes;

  // Each clash must be chosen, and each narrative part carried over
  // decided, before the form saves against the newer version. Each shows
  // its own error once Save is pressed.
  const unchosen = settlements.filter(
    (settlement) => settlement.kind === "clash" && !choices[settlement.field],
  );
  const evidenceRequired = value.status === "implemented" || value.status === "verified";
  const hazardChoices = hazards.map((hazard) => ({
    value: hazard.id,
    label: `${hazard.id}: ${hazard.title}`,
  }));
  // A link to a hazard not in the list is kept, and shown, rather than dropped.
  for (const id of value.hazards) {
    if (!hazardChoices.some((choice) => choice.value === id)) {
      hazardChoices.push({ value: id, label: id });
    }
  }

  function set<K extends keyof MitigationDraft>(key: K, next: MitigationDraft[K]) {
    if (readOnly) return;
    setValue((current) => ({ ...current, [key]: next }));
  }

  /** A value as a clash shows it: a list of hazards by identifier, a choice by its word. */
  function shown(recorded: MitigationDraft[MitigationFormField]): string {
    if (recorded === null) return "Not chosen";
    if (Array.isArray(recorded))
      return recorded.length ? recorded.join(", ") : "No hazards linked";

    return recorded;
  }

  /**
   * A field settled on reopening: who changed it, above the field, or a
   * clash to choose, in its place, with the field to edit if the person
   * chooses to edit their version.
   */
  function settled(field: MitigationFormField, editor?: ReactNode): ReactNode {
    const settlement = settlements.find((each) => each.field === field);

    if (!settlement) return null;
    if (settlement.kind === "theirs")
      return <BodyText>{changedSinceText(LABELS[field], settlement.by)}</BodyText>;

    return (
      <FieldClash
        label={LABELS[field]}
        mine={shown(settlement.mine)}
        theirs={shown(settlement.theirs)}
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
  function slot(field: MitigationFormField, input: ReactNode): ReactNode {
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

    const complete = completeMitigation(value);
    if (prepared.kind !== "send" || !complete || unchosen.length > 0) {
      // Each field showing an error counts once: `mitigationProblems` gives
      // one message for each field. A problem that somehow has no field
      // still counts, so the page never says nothing.
      const fields =
        mitigationProblems(value).length +
        unchosen.length +
        (prepared.kind === "stop" ? prepared.count : 0);

      if (fields > 0 || prepared.kind !== "refused")
        onProblems?.(Math.max(fields, 1), prepared.kind === "refused");
      return;
    }

    onSubmit(prepared.entries ? { ...complete, narrative: prepared.entries } : complete);
  }

  return (
    <form onSubmit={submit} onInvalid={() => setTried(true)} noValidate>
      <Stack gap="lg">
        {readOnly && !readOnlyExplained && (
          <StateMessage
            icon={<IconAlertTriangle />}
            colour="warning"
            title="Read-only draft"
            description="Editing is no longer available. Your opened draft is kept; no save is enabled."
          />
        )}
        <Fieldset variant="unstyled" legend="Mitigation details">
          <Stack gap="lg">
            {slot(
              "title",
              <TextField
                label="Mitigation title"
                required
                maxLength={200}
                readOnly={readOnly}
                value={value.title}
                onChange={(event) => set("title", event.currentTarget.value)}
                error={
                  fieldErrors["title"] ??
                  (tried && !value.title.trim() ? "Give the mitigation a title." : undefined)
                }
              />,
            )}
            <GuidanceNote
              icon={<IconAlertTriangle />}
              colour="warning"
              title="Mitigation status does not change risk"
              description="Linking, implementing, verifying or withdrawing a mitigation never changes a hazard's severity or likelihood automatically. Review the assessment separately. A recorded verification is the author's judgement, not certification by Turva."
            />
            {slot(
              "status",
              <SelectField
                label="Mitigation status"
                readOnly={readOnly}
                aria-readonly={readOnly}
                data={options.statuses.map((status) => ({
                  value: status,
                  label: capitalised(status),
                }))}
                value={value.status}
                allowDeselect={false}
                onChange={(next) => {
                  if (next && isMitigationStatus(next)) set("status", next);
                }}
                error={fieldErrors["status"]}
              />,
            )}
            {slot(
              "owner",
              <ResponsiblePersonField
                choices={responsible}
                value={value.owner}
                onChange={setOwner}
                readOnly={readOnly}
                error={
                  fieldErrors["owner"] ??
                  (tried && !value.owner.trim() ? CHOOSE_OWNER : undefined)
                }
              />,
            )}
            {slot(
              "control_type",
              <SelectField
                label="Control type"
                required
                readOnly={readOnly}
                aria-readonly={readOnly}
                description="Controls are listed strongest first: elimination, technical, warning, then procedural."
                placeholder="Select a control type"
                data={options.control_types.map((type) => ({
                  value: type,
                  label: capitalised(type),
                }))}
                value={value.control_type}
                allowDeselect={false}
                onChange={(next) => {
                  if (next && isControlType(next)) set("control_type", next);
                }}
                error={
                  fieldErrors["control_type"] ??
                  (tried && value.control_type === null ? "Choose a control type." : undefined)
                }
              />,
            )}
            <OpenedVersion version={version} reference={reference} />
            {slot(
              "evidence",
              <TextAreaField
                label="Implementation and verification evidence"
                required={evidenceRequired}
                readOnly={readOnly}
                description="Record what demonstrates the control is in place and effective: a test, report, date or document reference. Proposed controls are not evidence of risk reduction."
                autosize
                minRows={4}
                value={value.evidence}
                onChange={(event) => set("evidence", event.currentTarget.value)}
                error={
                  fieldErrors["evidence"] ??
                  (tried && evidenceRequired && !value.evidence.trim()
                    ? `A mitigation marked ${value.status} needs implementation and verification evidence.`
                    : undefined)
                }
              />,
            )}
            {slot(
              "hazards",
              <MultiSelectField
                label="Linked hazards"
                description="Adding or removing a link updates both records. It does not change the hazard's assessment."
                readOnly={readOnly}
                data={hazardChoices}
                value={value.hazards}
                searchable
                nothingFoundMessage="No hazards match"
                removeLabel={(option) => `Remove ${option.value} from linked hazards`}
                placeholder={
                  value.hazards.length === 0 ? "Optional: choose hazards" : undefined
                }
                onChange={(next) => set("hazards", next)}
                error={fieldErrors["hazards"]}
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
        <BodyText>
          This is a record of evidence, not clinical approval. Do not enter patient data.
        </BodyText>
        {!readOnly && (
          <NewerVersionNote
            message={newerVersionSaved ? NEWER_BESIDE_RECORD_SAVE : undefined}
          />
        )}
        <ButtonPair
          acceptLabel="Save mitigation"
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
