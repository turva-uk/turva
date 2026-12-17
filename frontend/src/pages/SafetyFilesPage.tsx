import { Stack } from "@mantine/core";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";

import { ApiError } from "../api/client";
import type { SafetyFile } from "../api/types";
import ActionCard from "../components/action-card";
import { ExtraButton } from "../components/button";
import { IconFilePlus } from "../components/icons/appIcons";
import SafetyCaseTable from "../components/safety/SafetyCaseTable";
import { PageHeader } from "../components/typography";
import { listFiles } from "../lib/safety";

export function SafetyFilesPage() {
  const navigate = useNavigate();
  const [files, setFiles] = useState<SafetyFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const createFile = () => void navigate("/safety-files/new");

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
          <ExtraButton
            aria-label="Create safety file"
            icon={<IconFilePlus />}
            onClick={createFile}
          />
        }
        // Any verified account may create a safety file, so everyone with
        // none is offered the first.
        emptyAction={
          <ActionCard
            icon={<IconFilePlus />}
            title="You have no safety files yet"
            subtitle="A safety file holds the hazards, risk assessments, mitigations and safety case for one system."
            buttonLabel="Create safety file"
            onClick={createFile}
          />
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
