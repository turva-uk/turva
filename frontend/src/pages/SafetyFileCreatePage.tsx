import { Box, Stack } from "@mantine/core";
import { useRef } from "react";
import { Controller } from "react-hook-form";
import { useNavigate } from "react-router";

import type { OrganisationSummary, SafetyFile } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { useSession } from "../auth/useSession";
import { SelectField, TextAreaField, TextField } from "../components/form";
import { Form, FormStatus, SubmitButton, useFormContext } from "../components/form/Form";
import type { FormSubmitResult } from "../components/form/Form";
import { IconAlertTriangle, IconLock, IconUser } from "../components/icons/appIcons";
import { GuidanceNote } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import { BodyText, ErrorMessage, PageHeader, TextLink } from "../components/typography";
import { guidePath } from "../guides/registry";
import { apiFailure } from "../lib/forms";
import type { PageMessageInput } from "../components/page-message";
import { createFile } from "../lib/safety";
import type { SafetyFileInput } from "../lib/safety";

const FIELDS = ["name", "standard", "organisation_id", "intended_use", "reason"] as const;

const STANDARDS: { value: SafetyFileInput["standard"]; label: string }[] = [
  { value: "DCB0160", label: "DCB0160 - deploying a system" },
  { value: "DCB0129", label: "DCB0129 - manufacturing a system (template not yet available)" },
];

/**
 * The organisations a new file can be created in: those where the person
 * holds a current CSO appointment. The server checks again when it creates
 * the file, so this only decides what is offered.
 */
function creationChoices(
  organisations: OrganisationSummary[],
): { value: string; label: string }[] {
  const eligible = organisations.filter((organisation) => organisation.membership.eligible_cso);

  return eligible.map((organisation) => {
    // Two organisations can share a name, so a shared one shows its reference.
    const shared = eligible.some(
      (other) => other.id !== organisation.id && other.name === organisation.name,
    );

    return {
      value: organisation.id,
      label: shared
        ? `${organisation.name} (${organisation.id.slice(0, 8)})`
        : organisation.name,
    };
  });
}

/** Narrow a select's value to one of the two standards. */
function isStandard(value: string | null): value is SafetyFileInput["standard"] {
  return STANDARDS.some((standard) => standard.value === value);
}

function CreateFields() {
  const navigate = useNavigate();
  const { methods } = useFormContext<SafetyFileInput>();
  const { errors } = methods.formState;
  const standard = methods.watch("standard");
  const organisations = useApiResource<OrganisationSummary[]>("/organisations/");
  const choices = creationChoices(organisations.data ?? []);

  return (
    <Stack>
      <TextField
        label="System name"
        description="For example: BP@Home remote blood pressure monitoring."
        required
        maxLength={200}
        autoComplete="off"
        {...methods.register("name", { required: "Enter the system's name" })}
        error={errors.name?.message}
      />
      <Controller
        control={methods.control}
        name="standard"
        render={({ field }) => (
          <SelectField
            label="Standard"
            data={STANDARDS}
            value={field.value}
            allowDeselect={false}
            onChange={(value) => {
              if (isStandard(value)) field.onChange(value);
            }}
            error={errors.standard?.message}
          />
        )}
      />
      {standard === "DCB0129" && (
        // A quiet note rather than a filled warning: nothing has gone wrong,
        // the author is choosing knowingly. Still announced as it appears.
        <Box role="alert">
          <GuidanceNote
            icon={<IconAlertTriangle />}
            colour="warning"
            title="Deployment template only"
            description="Turva currently starts both standards from the DCB0160 deployment template. This is not a DCB0129 document set and needs revision before use."
          />
        </Box>
      )}
      {/* Chosen, never typed: nothing is chosen at first, even with one
          organisation, so the choice is always deliberate. */}
      <Controller
        control={methods.control}
        name="organisation_id"
        rules={{ required: "Choose the organisation" }}
        render={({ field }) => (
          <SelectField
            label="Organisation"
            placeholder={
              organisations.loading ? "Loading your organisations…" : "Select an organisation"
            }
            required
            disabled={organisations.loading || organisations.error !== null}
            data={choices}
            value={field.value || null}
            onChange={(value) => {
              // The appointment the form shows goes with the choice, so the
              // server refuses the file if it changes before the save.
              const chosen = organisations.data?.find((choice) => choice.id === value);
              methods.setValue("expected_appointment", chosen?.membership.appointment_id ?? "");
              field.onChange(value ?? "");
            }}
            onBlur={field.onBlur}
            error={errors.organisation_id?.message}
          />
        )}
      />
      {organisations.data !== null && organisations.error === null && choices.length === 0 && (
        // The session said this person could create a file, but their
        // appointment has gone since. The server would refuse the file too.
        <ErrorMessage>
          You do not hold a current CSO appointment in any organisation, so you cannot create a
          safety file. Reload the page.
        </ErrorMessage>
      )}
      {organisations.error && (
        // About this one field, so it stays beside it. The form cannot be
        // sent without a choice, and reloading the page loads them again.
        <ErrorMessage>
          Could not load your organisations. {organisations.error} Reload the page to try again.
        </ErrorMessage>
      )}
      {/* A quiet note rather than a warning: the choice is final, and
          colleagues are added on the team page once the file exists. */}
      <GuidanceNote
        icon={<IconLock />}
        title="You become its accountable CSO"
        description="Turva does not move a safety file between organisations. You become its accountable CSO, and can add colleagues on its clinical safety team page."
      />
      <TextAreaField
        label="Reason for this team decision"
        required
        autosize
        minRows={3}
        maxLength={2000}
        {...methods.register("reason", { required: "Give a reason for this team decision" })}
        error={errors.reason?.message}
      />
      <TextAreaField
        label="Intended use"
        description="What the system is for, who uses it, and in what setting. Do not enter patient data."
        required
        minRows={5}
        autosize
        {...methods.register("intended_use", { required: "Describe the intended use" })}
        error={errors.intended_use?.message}
      />
      <BodyText>
        Saving creates a private repository and its first attributable version. It is not a
        completed safety case or approval to deploy.
      </BodyText>
      {/* Cancel goes back to the list; the form asks first if anything was typed. */}
      <SubmitButton onCancel={() => void navigate("/safety-files")} />
    </Stack>
  );
}

export function SafetyFileCreatePage() {
  const { user } = useSession();
  const navigate = useNavigate();
  // The new file, for opening it and saying where it is once the save has
  // succeeded.
  const created = useRef<SafetyFile | null>(null);

  // The side bar shows this page as "Create" beneath "Safety files".
  usePageSublink({ parent: "/safety-files", to: "/safety-files/new", label: "Create" });

  async function create(values: SafetyFileInput): Promise<FormSubmitResult<SafetyFileInput>> {
    try {
      const file = await createFile(values);
      created.current = file;

      return { state: "success", message: { title: "Safety file created" } };
    } catch (error) {
      return apiFailure<SafetyFileInput>(error, "Could not create the safety file", FIELDS);
    }
  }

  return (
    <Box>
      <Stack>
        <PageHeader title="Create a safety file" />

        <Form<SafetyFileInput>
          defaultValues={{
            name: "",
            standard: "DCB0160",
            organisation_id: "",
            intended_use: "",
            expected_appointment: "",
            reason: "",
          }}
          onSubmit={create}
          onSuccess={(values) => {
            const file = created.current;
            if (!file) return;

            // In the words the team page uses when it adopts a file.
            const flash: PageMessageInput = {
              variant: "success",
              title: "Safety file created",
              description: `${values.name} is created in ${file.organisation}, with ${user?.full_name || user?.email || "you"} as its accountable CSO.`,
            };
            void navigate(`/safety-files/${file.slug}`, { state: { flash } });
          }}
          submitLabel="Create safety file"
          submittingLabel="Creating…"
        >
          <Stack>
            <FormStatus retainsDraft />
            <BodyText>
              Start a clinical safety management file for one system. The documents start as
              drafts, with unanswered sections marked “To be completed”.
            </BodyText>
            <TextLink to={guidePath("create-a-safety-file")} standalone>
              Guide: create a safety file
            </TextLink>
            {/* Who the first version is recorded against, with the way to check it:
                a quiet nudge, so "Create safety file" stays the page's main action.
                The button is a link, so the profile can open in a new tab without
                losing what has been typed here. */}
            <GuidanceNote
              icon={<IconUser />}
              title={`Recorded in your name: ${user?.full_name || user?.email || "you"}`}
              description="The first version is attributed to you. Check your profile and CSO declaration are right before creating it."
              action={{ label: "Check your profile", to: "/settings/profile" }}
            />
            <CreateFields />
          </Stack>
        </Form>
      </Stack>
    </Box>
  );
}
