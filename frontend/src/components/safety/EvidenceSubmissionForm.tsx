/**
 * EvidenceSubmissionForm Component
 *
 * A member's form for sending evidence on a mitigation delegated to them
 * (ADR 0018): a statement of what they did and what shows it is in place,
 * and any number of one-line references, such as a ticket or a document's
 * name. A CSO on the file's team then verifies it or returns it. Sending
 * evidence never changes the mitigation's status: only a CSO's
 * verification does.
 *
 * - **The statement is required**, and is sent exactly as typed.
 * - **References are one line each**, with no limit on how many. A blank
 *   one is left out; the rest are sent as typed. They are shown later as
 *   plain text, never as links.
 * - **A failed send keeps every word**, and says why through the shared
 *   `Form`. Leaving with an unsent draft asks first, through the one
 *   leave-page process.
 * - **Its messages show directly below the page's title**, as every
 *   form's do, though the form sits lower down the page. A failure takes
 *   focus there. With no page, as in a story, they show at the top of the
 *   form.
 *
 * The caller sends the version the page opened, and decides what a
 * success does: the form shows no message of its own for one. Give the
 * form a new `key` once a send succeeds, so the next submission starts
 * blank.
 *
 * @example
 * ```tsx
 * <EvidenceSubmissionForm key={data.head_sha} onSubmit={send} />
 * ```
 */

import { Box, Group, Stack } from "@mantine/core";
import { useFieldArray } from "react-hook-form";

import { IconButton, SecondaryButton } from "@/components/button";
import { Form, FormStatus, SubmitButton, useFormContext } from "@/components/form/Form";
import type { FormState, FormSubmitResult } from "@/components/form/Form";
import TextAreaField from "@/components/form/TextAreaField";
import TextField from "@/components/form/TextField";
import { IconTrash } from "@/components/icons/appIcons";

/** The longest statement and reference the server takes. */
export const STATEMENT_LIMIT = 20000;
export const REFERENCE_LIMIT = 1000;

/** What the form holds. Each reference is an object, as a field list needs. */
export interface EvidenceValues {
  statement: string;
  references: { value: string }[];
}

/** What the form sends: the statement as typed, and the references that are not blank. */
export interface EvidenceSubmissionInput {
  statement: string;
  references: string[];
}

export interface EvidenceSubmissionFormProps {
  /**
   * Sends it, with the version the page opened, and says how it went. A
   * failure keeps the draft, and its message shows under the page's title.
   */
  onSubmit: (input: EvidenceSubmissionInput) => Promise<FormSubmitResult<EvidenceValues>>;
}

/** What the form holds before a press, during one, and after a success. */
const QUIET: ReadonlySet<FormState> = new Set(["idle", "validating", "submitting", "success"]);

/**
 * The form's message: how many fields need attention, or why a send
 * failed. A success is the page's to announce, since it reads the page
 * again and the form starts blank.
 */
function EvidenceStatus() {
  const { formState, statusMessage } = useFormContext<EvidenceValues>();
  if (QUIET.has(formState) || !statusMessage) return null;

  return <FormStatus retainsDraft />;
}

function EvidenceFields() {
  const { methods } = useFormContext<EvidenceValues>();
  const { errors } = methods.formState;
  const { fields, append, remove } = useFieldArray({
    control: methods.control,
    name: "references",
  });

  return (
    <Stack gap="md">
      <TextAreaField
        label="Evidence"
        description="What you did, and what shows it is in place: a test, a date, a document."
        required
        autosize
        minRows={4}
        {...methods.register("statement", {
          validate: (value) => value.trim().length > 0 || "Write what shows it is in place.",
          maxLength: {
            value: STATEMENT_LIMIT,
            message: `Keep the evidence to ${STATEMENT_LIMIT.toLocaleString("en-GB")} characters.`,
          },
        })}
        error={errors.statement?.message}
      />

      {fields.map((field, index) => (
        <Group key={field.id} gap="sm" align="flex-end" wrap="nowrap">
          <Box flex={1} miw={0}>
            <TextField
              label={`Reference ${index + 1}`}
              description={
                index === 0
                  ? "One line, such as a ticket number, a document's name or a web address."
                  : undefined
              }
              {...methods.register(`references.${index}.value`, {
                maxLength: {
                  value: REFERENCE_LIMIT,
                  message: `Keep each reference to ${REFERENCE_LIMIT.toLocaleString("en-GB")} characters.`,
                },
              })}
              error={errors.references?.[index]?.value?.message}
            />
          </Box>
          <IconButton
            icon={<IconTrash />}
            variant="subtle"
            aria-label={`Remove reference ${index + 1}`}
            onClick={() => remove(index)}
          />
        </Group>
      ))}

      <Group>
        <SecondaryButton onClick={() => append({ value: "" })}>Add a reference</SecondaryButton>
      </Group>
    </Stack>
  );
}

export default function EvidenceSubmissionForm({ onSubmit }: EvidenceSubmissionFormProps) {
  return (
    <Form<EvidenceValues>
      defaultValues={{ statement: "", references: [{ value: "" }] }}
      onSubmit={(values) =>
        onSubmit({
          statement: values.statement,
          references: values.references
            .map((reference) => reference.value)
            .filter((reference) => reference.trim().length > 0),
        })
      }
      submitLabel="Send evidence"
      submittingLabel="Sending…"
    >
      <Stack gap="md">
        <EvidenceStatus />
        <EvidenceFields />
        <SubmitButton />
      </Stack>
    </Form>
  );
}
