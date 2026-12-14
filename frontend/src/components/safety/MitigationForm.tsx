/**
 * MitigationForm Component
 *
 * Add or change one mitigation: its title, status, responsible person and
 * control type; its implementation and verification evidence; the hazards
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
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";

import ButtonPair from "@/components/button/ButtonPair";
import SecondaryButton from "@/components/button/SecondaryButton";
import { MultiSelectField, SelectField, TextAreaField, TextField } from "@/components/form";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import type { DocumentDraft, EditorIntegrityFailure } from "@/components/markdown-editor";
import { GuidanceNote, StateMessage } from "@/components/message-cards";
import { BodyText, BodyTextBold, BodyTextInline, ErrorMessage } from "@/components/typography";
import {
  blankMitigation,
  completeMitigation,
  isControlType,
  isMitigationStatus,
  mitigationInputFrom,
  mitigationProblems,
  NEW_NARRATIVE,
  type Hazard,
  type Mitigation,
  type MitigationDraft,
  type MitigationInput,
  type MitigationOptions,
  type NarrativeParts,
} from "@/lib/safety";

import NarrativeField from "./NarrativeField";
import { narrativeSave } from "./narrativeSave";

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
      <TextField label="Responsible email address" value={record.owner} readOnly />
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
}: Omit<MitigationFormProps, "initial"> & { initial: MitigationDraft }) {
  const [value, setValue] = useState<MitigationDraft>(initial);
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

  const problems = mitigationProblems(value);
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTried(true);
    if (saving || readOnly) return;

    // The narrative is checked first, so an unticked part is shown beside
    // its box, and moved to, even while another field is missing. A save
    // Turva cannot prove is said directly below the title.
    const prepared = narrativeSave(narrative, narrativeDraft);
    if (prepared.kind === "refused") onNarrativeRefused?.(prepared.failure);

    const complete = completeMitigation(value);
    if (prepared.kind !== "send" || !complete) return;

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
            />
            <GuidanceNote
              icon={<IconAlertTriangle />}
              colour="warning"
              title="Mitigation status does not change risk"
              description="Linking, implementing, verifying or withdrawing a mitigation never changes a hazard's severity or likelihood automatically. Review the assessment separately. A recorded verification is the author's judgement, not certification by Turva."
            />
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
            />
            <TextField
              label="Responsible email address"
              type="email"
              required
              readOnly={readOnly}
              description="This records responsibility. It does not invite anyone or grant access."
              value={value.owner}
              onChange={(event) => set("owner", event.currentTarget.value)}
              error={
                fieldErrors["owner"] ??
                (tried && !value.owner.trim()
                  ? "Give the email address of the responsible person."
                  : undefined)
              }
            />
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
            />
            <OpenedVersion version={version} reference={reference} />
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
            />
            <MultiSelectField
              label="Linked hazards"
              description="Adding or removing a link updates both records. It does not change the hazard's assessment."
              readOnly={readOnly}
              data={hazardChoices}
              value={value.hazards}
              searchable
              nothingFoundMessage="No hazards match"
              removeLabel={(option) => `Remove ${option.value} from linked hazards`}
              placeholder={value.hazards.length === 0 ? "Optional: choose hazards" : undefined}
              onChange={(next) => set("hazards", next)}
              error={fieldErrors["hazards"]}
            />
            {/* Edited part by part. A part the editor cannot keep exactly,
                such as one with a comment or an image, is locked on its own,
                and changed only by unlocking it and ticking that it was
                checked, so nothing is lost unseen (TH-001). */}
            <NarrativeField
              parts={narrative}
              stored={value.body}
              readOnly={readOnly}
              onDraftChange={setNarrativeDraft}
              error={fieldErrors["narrative"]}
            />
          </Stack>
        </Fieldset>
        {tried && problems.length > 0 && (
          <Stack role="alert" aria-label="Mitigation validation problems" gap="xs">
            {problems.map((problem) => (
              <ErrorMessage key={problem}>{problem}</ErrorMessage>
            ))}
          </Stack>
        )}
        <BodyText>
          This is a record of evidence, not clinical approval. Do not enter patient data.
        </BodyText>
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
