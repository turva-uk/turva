/**
 * WorkshopRecordForm Component
 *
 * The pop-up form that records a clinical safety workshop (ADR 0018): the
 * day it was held, and optionally the day the next is due by. It opens over
 * the file's Workshops page, from **Record a workshop**. Turva does not host
 * or record workshops, so it keeps these dates only. The page offers it only
 * to the person who may record one, and does the saving.
 *
 * - **The day held is required** and cannot be after today.
 * - **The next due by day is optional**, and must be after the day held.
 *   Turva reminds the accountable CSO from the day after it.
 * - **A press on an incomplete form sends nothing**, and a refusal or a
 *   stale save is said at the top of the pop-up, under its title, with the
 *   dates kept as typed, as every `FormModal` does.
 * - **Once recorded, the pop-up says so**, with the day held, and a Close
 *   button. Cancel closes it without recording.
 *
 * A recorded workshop is never changed. A wrong one is put right by
 * recording another, and the latest recorded is the one that counts.
 *
 * @example
 * ```tsx
 * <WorkshopRecordForm opened={opened} onClose={close} onSubmit={record} />
 * ```
 */

import { Stack } from "@mantine/core";
import { Controller } from "react-hook-form";

import DateField from "@/components/form/DateField";
import { useFormContext } from "@/components/form/Form";
import type { FormSubmitResult } from "@/components/form/Form";
import { FormModal } from "@/components/form-modal";

/** What the form sends: days as YYYY-MM-DD, and an empty due date as "". */
export interface WorkshopValues {
  held_on: string;
  next_due_by: string;
}

export interface WorkshopRecordFormProps {
  /** Whether the pop-up is open. */
  opened: boolean;
  /** Closes it, on Cancel or Close, never while a save is under way. */
  onClose: () => void;
  /** Records the workshop, and says how it went. */
  onSubmit: (values: WorkshopValues) => Promise<FormSubmitResult<WorkshopValues>>;
  /** Today, as YYYY-MM-DD. Stories and tests pass a fixed day. */
  today?: string;
}

/** Today in the UK, as YYYY-MM-DD. */
function ukToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

/** The day after a YYYY-MM-DD day. */
function dayAfter(day: string): string {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);

  return next.toISOString().slice(0, 10);
}

function WorkshopFields({ today }: { today: string }) {
  const { methods } = useFormContext<WorkshopValues>();
  const heldOn = methods.watch("held_on");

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
          validate: (value) =>
            !value ||
            !heldOn ||
            value > heldOn ||
            "The next workshop must be due after the day this one was held.",
        }}
        render={({ field, fieldState }) => (
          <DateField
            label="Next workshop due by"
            description="Optional. Turva reminds you from the day after."
            value={field.value || null}
            onChange={(value) => field.onChange(value ?? "")}
            onBlur={field.onBlur}
            minDate={heldOn ? dayAfter(heldOn) : undefined}
            clearable
            error={fieldState.error?.message}
          />
        )}
      />
    </Stack>
  );
}

export default function WorkshopRecordForm({
  opened,
  onClose,
  onSubmit,
  today = ukToday(),
}: WorkshopRecordFormProps) {
  return (
    <FormModal<WorkshopValues>
      opened={opened}
      onClose={onClose}
      title="Record a workshop"
      intro="Record the day a clinical safety workshop was held. Turva keeps the dates only, and the hazards the workshop finds go in the hazard log."
      defaultValues={{ held_on: "", next_due_by: "" }}
      onSubmit={onSubmit}
      submitLabel="Record workshop"
      submittingLabel="Recording…"
    >
      <WorkshopFields today={today} />
    </FormModal>
  );
}
