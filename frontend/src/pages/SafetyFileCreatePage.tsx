import { Box, Stack } from "@mantine/core";
import { useRef } from "react";
import { useNavigate } from "react-router";

import type { OrganisationSummary, SafetyFile } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { useSession } from "../auth/useSession";
import type { FormSubmitResult } from "../components/form/Form";
import { usePageSublink } from "../components/navigation";
import type { PageMessageInput } from "../components/page-message";
import SafetyFileCreateForm from "../components/safety/SafetyFileCreateForm";
import { PageHeader } from "../components/typography";
import { apiFailure } from "../lib/forms";
import { createFile } from "../lib/safety";
import type { SafetyFileInput } from "../lib/safety";

/** The form's fields, so a refusal the server gives for one is shown beside it. */
const FIELDS = ["name", "standard", "organisation_id", "intended_use", "reason"] as const;

export function SafetyFileCreatePage() {
  const { user } = useSession();
  const navigate = useNavigate();
  const organisations = useApiResource<OrganisationSummary[]>("/organisations/");
  // The new file, for opening it and saying where it is once the save has
  // succeeded.
  const created = useRef<SafetyFile | null>(null);
  const name = user?.full_name || user?.email || "you";

  // The side bar shows this page as "Create" beneath "Safety files".
  usePageSublink({ parent: "/safety-files", to: "/safety-files/new", label: "Create" });

  async function create(values: SafetyFileInput): Promise<FormSubmitResult<SafetyFileInput>> {
    try {
      created.current = await createFile(values);

      return { state: "success", message: { title: "Safety file created" } };
    } catch (error) {
      return apiFailure<SafetyFileInput>(error, "Could not create the safety file", FIELDS);
    }
  }

  return (
    <Box>
      <Stack>
        <PageHeader title="Create a safety file" />
        <SafetyFileCreateForm
          organisations={organisations}
          recordedName={name}
          onSubmit={create}
          onSuccess={(values) => {
            const file = created.current;
            if (!file) return;

            // In the words the team page uses when it adopts a file.
            const flash: PageMessageInput = {
              variant: "success",
              title: "Safety file created",
              description: `${values.name} is created in ${file.organisation}, with ${name} as its accountable CSO.`,
            };
            void navigate(`/safety-files/${file.slug}`, { state: { flash } });
          }}
          onCancel={() => void navigate("/safety-files")}
        />
      </Stack>
    </Box>
  );
}
