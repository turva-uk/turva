import { Box, Stack } from "@mantine/core";
import { useRef } from "react";
import { Controller } from "react-hook-form";
import { useNavigate } from "react-router";

import { useSession } from "../auth/useSession";
import { SelectField, TextAreaField, TextField } from "../components/form";
import { Form, FormStatus, SubmitButton, useFormContext } from "../components/form/Form";
import type { FormSubmitResult } from "../components/form/Form";
import { IconAlertTriangle, IconUser } from "../components/icons/appIcons";
import { GuidanceNote } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import { BodyText, PageHeader, TextLink } from "../components/typography";
import { guidePath } from "../guides/registry";
import { apiFailure } from "../lib/forms";
import type { PageMessageInput } from "../components/page-message";
import { createFile } from "../lib/safety";
import type { SafetyFileInput } from "../lib/safety";

const FIELDS = ["name", "standard", "organisation", "intended_use"] as const;

const STANDARDS: { value: SafetyFileInput["standard"]; label: string }[] = [
  { value: "DCB0160", label: "DCB0160 - deploying a system" },
  { value: "DCB0129", label: "DCB0129 - manufacturing a system (template not yet available)" },
];

/** Narrow a select's value to one of the two standards. */
function isStandard(value: string | null): value is SafetyFileInput["standard"] {
  return STANDARDS.some((standard) => standard.value === value);
}

function CreateFields() {
  const navigate = useNavigate();
  const { methods } = useFormContext<SafetyFileInput>();
  const { errors } = methods.formState;
  const standard = methods.watch("standard");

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
      <TextField
        label="Organisation"
        description="To add this file to an organisation, adopt it from its clinical safety team page after creating it."
        required
        maxLength={200}
        autoComplete="organization"
        {...methods.register("organisation", { required: "Enter the organisation's name" })}
        error={errors.organisation?.message}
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
  // The new file's address, for opening it once the save has succeeded.
  const created = useRef<string | null>(null);

  // The side bar shows this page as "Create" beneath "Safety files".
  usePageSublink({ parent: "/safety-files", to: "/safety-files/new", label: "Create" });

  async function create(values: SafetyFileInput): Promise<FormSubmitResult<SafetyFileInput>> {
    try {
      const file = await createFile(values);
      created.current = file.slug;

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
            organisation: user?.organisation ?? "",
            intended_use: "",
          }}
          onSubmit={create}
          onSuccess={(values) => {
            if (!created.current) return;

            const flash: PageMessageInput = {
              variant: "success",
              title: "Safety file created",
              description: `${values.name} is created.`,
            };
            void navigate(`/safety-files/${created.current}`, { state: { flash } });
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
