/**
 * WorkshopRecordForm Component
 *
 * The form that records a clinical safety workshop (ADR 0019): the day it
 * was held, and optionally the day the next is due by, a title, who
 * attended and its minutes. It sits on the file's own **Record a
 * workshop** page, which offers it only to the person who may record one,
 * and does the saving. Minutes may also be written, or changed, afterwards
 * on the workshop's own page.
 *
 * - **The day held is required** and cannot be after today.
 * - **The next due by day is optional**, and must be after the day held
 *   and no more than 2 years after it.
 *   Turva reminds the accountable CSO from the day after it.
 * - **The title and attendees are optional**, so the day held is enough to
 *   record one. Attendees are chosen from the organisation's members.
 *   Choosing **Other** asks for anyone else's names, separated by commas.
 * - **The minutes are optional**, written in the editor the file's
 *   documents use, under "Do not enter patient data". They are sent part
 *   by part, as a document's save is, only when something was written,
 *   and the server proves them before recording anything.
 * - **A press on an incomplete form sends nothing**, and a refusal or a
 *   stale save is said directly below the page's title, with everything
 *   kept as typed, as every `Form` does.
 * - **Cancel goes back**, asking first when anything has been typed,
 *   minutes included.
 *
 * A recorded workshop is never changed. A wrong one is put right by
 * recording another, and the latest recorded is the one that counts.
 *
 * @example
 * ```tsx
 * <WorkshopRecordForm onSubmit={record} onSuccess={done} onCancel={back} />
 * ```
 */

import { Stack } from "@mantine/core";
import { useRef } from "react";
import { Controller } from "react-hook-form";

import type { NarrativeParts } from "@/api/types";

import DateField from "@/components/form/DateField";
import {
  Form,
  FormStatus,
  SubmitButton,
  problemsMessage,
  useFormContext,
} from "@/components/form/Form";
import type { FormSubmitResult } from "@/components/form/Form";
import MultiSelectField from "@/components/form/MultiSelectField";
import TextField from "@/components/form/TextField";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import MarkdownEditor, { type DocumentDraft } from "@/components/markdown-editor";
import type { SaveEntry } from "@/components/markdown-editor/blocks";
import { GuidanceNote } from "@/components/message-cards";
import { BodyText, BodyTextBold } from "@/components/typography";

import { narrativeSave } from "./narrativeSave";

import { OTHER_ATTENDEES, attendeeList, otherAttendees } from "./workshopText";

/**
 * What the form holds: days as YYYY-MM-DD, and anything left empty as "" or
 * []. `attendees` holds the members chosen, and `OTHER_ATTENDEES` when
 * Other is chosen, whose names are in `attendees_other`. `attendeeList`
 * turns the two into the names sent.
 */
export interface WorkshopValues {
  held_on: string;
  next_due_by: string;
  title: string;
  attendees: string[];
  attendees_other: string;
  /** Whether anything was written in the minutes, which the editor keeps itself. */
  minutes_changed: boolean;
}

/** The longest each detail may be, as the server allows. */
const WORKSHOP_LIMITS = { title: 120, attendee: 200, attendees: 50 };

export interface WorkshopRecordFormProps {
  /** Records the workshop, with the minutes' parts when any were written, and says how it went. */
  onSubmit: (
    values: WorkshopValues,
    minutes?: SaveEntry[],
  ) => Promise<FormSubmitResult<WorkshopValues>>;
  /** Runs once the workshop is recorded. */
  onSuccess: (values: WorkshopValues) => void;
  /** Leaves without recording. The form asks first when anything was typed. */
  onCancel: () => void;
  /** Today, as YYYY-MM-DD. Stories and tests pass a fixed day. */
  today?: string;
  /** The members the attendee field offers. Anyone else is named through Other. */
  attendeeNames?: string[];
  /** The parts the minutes open on, as Turva sent them, or why they cannot be written here. */
  minutes?: NarrativeParts;
}

const NO_MINUTES: NarrativeParts = { blocks: [], unavailable: null };

/** Today in the UK, as YYYY-MM-DD. */
function ukToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

// How far ahead a next workshop may be due, as the API allows.
const DUE_WITHIN_YEARS = 2;

/**
 * The last day a next workshop may be due: 2 years after the day held, by
 * the calendar, so a workshop held on 29 February is due by 28 February at
 * the latest. The API checks the same, so a mistyped year cannot stop the
 * reminders for decades.
 */
function latestDueBy(day: string): string {
  const [year = "", month = "", date = ""] = day.split("-");
  const later = Number(year) + DUE_WITHIN_YEARS;
  const leap = (later % 4 === 0 && later % 100 !== 0) || later % 400 === 0;
  const last = month === "02" && date === "29" && !leap ? "28" : date;

  return `${later}-${month}-${last}`;
}

/** The day after a YYYY-MM-DD day. */
function dayAfter(day: string): string {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);

  return next.toISOString().slice(0, 10);
}

function WorkshopFields({
  today,
  attendeeNames,
  minutes,
  onMinutesDraft,
  onCancel,
}: {
  today: string;
  attendeeNames: string[];
  minutes: NarrativeParts;
  onMinutesDraft: (draft: DocumentDraft) => void;
  onCancel: () => void;
}) {
  const { methods } = useFormContext<WorkshopValues>();
  const heldOn = methods.watch("held_on");
  const attendees = methods.watch("attendees");
  const attendeeChoices = [
    ...attendeeNames.map((name) => ({ value: name, label: name })),
    { value: OTHER_ATTENDEES, label: "Other" },
  ];

  return (
    <Stack gap="md">
      <Controller
        control={methods.control}
        name="held_on"
        rules={{
          required: "Enter the day the workshop was held.",
          validate: (value) =>
            value <= today || "A workshop can only be recorded once it has been held.",
        }}
        render={({ field, fieldState }) => (
          <DateField
            label="Held on"
            required
            value={field.value || null}
            onChange={(value) => field.onChange(value ?? "")}
            onBlur={field.onBlur}
            maxDate={today}
            error={fieldState.error?.message}
          />
        )}
      />
      <Controller
        control={methods.control}
        name="next_due_by"
        rules={{
          validate: {
            after: (value) =>
              !value ||
              !heldOn ||
              value > heldOn ||
              "The next workshop must be due after the day this one was held.",
            within: (value) =>
              !value ||
              !heldOn ||
              value <= latestDueBy(heldOn) ||
              "The next workshop must be due within 2 years of the day this one was held.",
          },
        }}
        render={({ field, fieldState }) => (
          <DateField
            label="Next workshop due by"
            value={field.value || null}
            onChange={(value) => field.onChange(value ?? "")}
            onBlur={field.onBlur}
            minDate={heldOn ? dayAfter(heldOn) : undefined}
            clearable
            error={fieldState.error?.message}
          />
        )}
      />
      <Controller
        control={methods.control}
        name="title"
        rules={{
          maxLength: {
            value: WORKSHOP_LIMITS.title,
            message: `Keep the title to ${WORKSHOP_LIMITS.title} characters.`,
          },
        }}
        render={({ field, fieldState }) => (
          <TextField
            label="Title"
            value={field.value}
            onChange={(event) => field.onChange(event.currentTarget.value)}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
          />
        )}
      />
      <Controller
        control={methods.control}
        name="attendees"
        rules={{
          validate: (value) =>
            attendeeList(value, methods.getValues("attendees_other")).length <=
              WORKSHOP_LIMITS.attendees || `List up to ${WORKSHOP_LIMITS.attendees} attendees.`,
        }}
        render={({ field, fieldState }) => (
          <MultiSelectField
            label="Attendees"
            description="Choose Other to name anyone who is not a member."
            data={attendeeChoices}
            // Choosing Other closes the list, so its field shows at once.
            closesOn={[OTHER_ATTENDEES]}
            value={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
          />
        )}
      />
      {attendees.includes(OTHER_ATTENDEES) && (
        <Controller
          control={methods.control}
          name="attendees_other"
          rules={{
            validate: (value) => {
              const names = otherAttendees(value);
              if (names.length === 0) return "Name who else attended, or take Other off.";
              if (names.some((name) => name.length > WORKSHOP_LIMITS.attendee)) {
                return `Keep each name to ${WORKSHOP_LIMITS.attendee} characters.`;
              }

              return true;
            },
          }}
          render={({ field, fieldState }) => (
            <TextField
              label="Other attendees"
              description="Separate names with commas."
              required
              value={field.value}
              onChange={(event) => field.onChange(event.currentTarget.value)}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
      )}
      <Stack gap="xs">
        <GuidanceNote
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Do not enter patient data"
        />
        {minutes.blocks === null ? (
          <Stack gap="xs">
            <BodyTextBold>Minutes</BodyTextBold>
            <BodyText>{minutes.unavailable}</BodyText>
          </Stack>
        ) : (
          <MarkdownEditor
            label="Minutes"
            blocks={minutes.blocks}
            marks={minutes.marks ?? false}
            callouts={minutes.callouts ?? true}
            onDraftChange={(draft) => {
              onMinutesDraft(draft);
              // The editor keeps the minutes itself, so the form hears of a
              // change here, for its leave check.
              if (draft.changed && !methods.getValues("minutes_changed")) {
                methods.setValue("minutes_changed", true, { shouldDirty: true });
              }
            }}
            tall
          />
        )}
      </Stack>
      <SubmitButton onCancel={onCancel} />
    </Stack>
  );
}

export default function WorkshopRecordForm({
  onSubmit,
  onSuccess,
  onCancel,
  today = ukToday(),
  attendeeNames = [],
  minutes = NO_MINUTES,
}: WorkshopRecordFormProps) {
  const minutesDraft = useRef<DocumentDraft | null>(null);

  // Sends the minutes' parts only when something was written, and stops,
  // saying why, when a part needs attention or cannot be saved.
  async function submit(values: WorkshopValues): Promise<FormSubmitResult<WorkshopValues>> {
    const prepared = narrativeSave(minutes, minutesDraft.current);
    if (prepared.kind === "stop") {
      return { state: "error", message: problemsMessage(prepared.count, "part") };
    }
    if (prepared.kind === "refused") {
      const detail =
        prepared.failure.kind === "not-saved"
          ? prepared.failure.detail
          : "Turva cannot save these minutes here.";

      return { state: "error", message: { title: "Not recorded", description: detail } };
    }

    return prepared.entries ? onSubmit(values, prepared.entries) : onSubmit(values);
  }

  return (
    <Form<WorkshopValues>
      defaultValues={{
        held_on: "",
        next_due_by: "",
        title: "",
        attendees: [],
        attendees_other: "",
        minutes_changed: false,
      }}
      onSubmit={submit}
      onSuccess={onSuccess}
      submitLabel="Record workshop"
      submittingLabel="Recording…"
    >
      <Stack>
        <FormStatus retainsDraft />
        <WorkshopFields
          today={today}
          attendeeNames={attendeeNames}
          minutes={minutes}
          onMinutesDraft={(draft) => {
            minutesDraft.current = draft;
          }}
          onCancel={onCancel}
        />
      </Stack>
    </Form>
  );
}
