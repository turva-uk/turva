import { Stack } from "@mantine/core";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";

import { ApiError } from "../api/client";
import type { ListedSafetyFile } from "../api/types";
import { useSession } from "../auth/useSession";
import ActionCard from "../components/action-card";
import { ExtraButton } from "../components/button";
import { IconFilePlus } from "../components/icons/appIcons";
import SafetyCaseTable from "../components/safety/SafetyCaseTable";
import { PageHeader } from "../components/typography";
import { listFiles } from "../lib/safety";

export function SafetyFilesPage() {
  const navigate = useNavigate();
  const { user, refresh } = useSession();
  // Only a person with a current CSO appointment may create a safety file,
  // so only they are offered the button and the first file's card.
  const mayCreate = Boolean(user?.can_create_safety_file);
  const [files, setFiles] = useState<ListedSafetyFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const createFile = () => void navigate("/safety-files/new");

  useEffect(() => {
    // The session is read once when the app loads, and an appointment can be
    // withdrawn since. Reading it again here keeps the button in step with
    // the server, which refuses the save either way. The page stays mounted
    // while it reads.
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();

    listFiles(controller.signal)
      .then(setFiles)
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof ApiError ? reason.message : "Something went wrong. Try again.",
        );
      });

    return () => controller.abort();
  }, []);

  return (
    <Stack>
      <PageHeader title="Your safety files" />

      <SafetyCaseTable
        action={
          mayCreate ? (
            <ExtraButton
              aria-label="Create safety file"
              icon={<IconFilePlus />}
              onClick={createFile}
            />
          ) : undefined
        }
        emptyAction={
          mayCreate ? (
            <ActionCard
              icon={<IconFilePlus />}
              title="You have no safety files yet"
              subtitle="A safety file holds the hazards, risk assessments, mitigations and safety case for one system."
              buttonLabel="Create safety file"
              onClick={createFile}
            />
          ) : undefined
        }
        cases={files ?? []}
        loading={files === null && error === null}
        error={error ? `Could not load your safety files. ${error}` : null}
        label="Safety files"
        onSelect={(file) => void navigate(`/safety-files/${file.slug}`)}
      />
    </Stack>
  );
}
