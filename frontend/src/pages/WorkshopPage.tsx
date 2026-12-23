/**
 * One clinical safety workshop's page (ADR 0019), at
 * `/safety-files/:slug/workshops/:number`, opened from a row of the
 * Workshops list. It shows every detail recorded and the minutes, through
 * `WorkshopDetail`.
 *
 * Someone who may edit the file writes the minutes here, in the editor the
 * file's documents use. A save sends the parts and the version the page
 * read as `expected_head`; a save refused because somebody saved first
 * keeps the draft on screen, read-only, with a link to the latest version.
 * Leaving with unsaved changes asks first.
 *
 * The side bar shows Safety files › the file › Workshops › the workshop.
 * Editing the minutes adds no level.
 */

import { Box, Stack } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";

import { ApiError } from "../api/client";
import type { WorkshopMinutes } from "../api/types";
import { PageSpinner } from "../components/loading-spinner";
import type { SaveEntry } from "../components/markdown-editor/blocks";
import { GuidanceNote } from "../components/message-cards";
import { PageStateMessage } from "../components/page-message";
import { IconAlertCircle, IconAlertTriangle } from "../components/icons/appIcons";
import { usePageSublink } from "../components/navigation";
import { useReplaceableMessage } from "../components/page-message";
import SafetyDocumentEditor from "../components/safety/SafetyDocumentEditor";
import WorkshopDetail from "../components/safety/WorkshopDetail";
import { workshopName } from "../components/safety/workshopText";
import { BodyText, PageHeader } from "../components/typography";
import {
  getWorkshopMinutes,
  isNotFound,
  narrativeReadingOf,
  saveWorkshopMinutes,
} from "../lib/safety";

const NOT_FOUND = "That workshop does not exist, or you do not have access to it.";

export function WorkshopPage() {
  const { slug = "", number = "" } = useParams();

  return <OpenedWorkshop key={JSON.stringify([slug, number])} slug={slug} number={number} />;
}

function OpenedWorkshop({ slug, number: given }: { slug: string; number: string }) {
  const number = /^[1-9][0-9]{0,8}$/.test(given) ? Number(given) : null;
  const [data, setData] = useState<WorkshopMinutes | null>(null);
  const [error, setError] = useState<string | null>(number === null ? NOT_FOUND : null);
  const [editing, setEditing] = useState(false);
  // The answer to the last save, kept until the editor closes on it.
  const saved = useRef<WorkshopMinutes | null>(null);
  const showOutcome = useReplaceableMessage();

  useEffect(() => {
    if (number === null) return;
    const controller = new AbortController();

    getWorkshopMinutes(slug, number, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setData(loaded);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (isNotFound(reason)) setError(NOT_FOUND);
        else setError(reason instanceof ApiError ? reason.message : "Something went wrong.");
      });

    return () => controller.abort();
  }, [slug, number]);

  const filePath = `/safety-files/${slug}`;
  const workshopsPath = `${filePath}/workshops`;
  usePageSublink(
    data
      ? [
          { parent: "/safety-files", to: filePath, label: data.safety_file.name },
          { parent: filePath, to: workshopsPath, label: "Workshops" },
          {
            parent: workshopsPath,
            to: `${workshopsPath}/${data.workshop.number}`,
            label: workshopName(data.workshop),
          },
        ]
      : null,
  );

  if (error) {
    return (
      <Stack>
        <PageHeader title="Workshop" />
        <PageStateMessage
          role="alert"
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load that workshop"
          description={error}
        />
      </Stack>
    );
  }
  if (!data || number === null) return <PageSpinner label="Loading the workshop" />;

  const title = workshopName(data.workshop);
  const here = `${workshopsPath}/${number}`;
  const blocks = data.editing?.blocks ?? null;

  const save = async (entries: SaveEntry[], expectedHead: string) => {
    saved.current = await saveWorkshopMinutes(slug, number, {
      entries,
      expected_head: expectedHead,
    });
  };

  // Shows what Git now holds, and closes the editor. The editor calls it
  // only when nothing typed after Save would be lost by it.
  const closeSaved = () => {
    const next = saved.current;
    if (!next) return;

    saved.current = null;
    const changed = next.head_sha !== data.head_sha;
    setData(next);
    setEditing(false);
    showOutcome(
      changed
        ? {
            variant: "success",
            title: "Minutes saved",
            description: `The minutes of ${title}.`,
          }
        : {
            variant: "success",
            title: "Nothing needed saving",
            description: "The minutes are as they were, so Turva made no new version.",
          },
    );
  };

  if (editing && data.can_edit && blocks) {
    return (
      <Box>
        <Stack gap="lg">
          <PageHeader title={title} />
          <SafetyDocumentEditor
            key={data.head_sha}
            title="minutes"
            blocks={blocks}
            marks={data.editing?.marks ?? false}
            callouts={data.editing?.callouts ?? true}
            headSha={data.head_sha}
            latestHref={here}
            onSave={save}
            onSaved={closeSaved}
            onCancel={() => setEditing(false)}
            // Under the save's own message, so an error stays directly
            // below the title.
            notice={
              <GuidanceNote
                icon={<IconAlertTriangle />}
                colour="warning"
                title="Do not enter patient data"
              />
            }
            autofocus
          />
        </Stack>
      </Box>
    );
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={title} />
        <WorkshopDetail
          workshop={data.workshop}
          minutes={data.reading === null ? null : narrativeReadingOf(data.reading)}
          slug={slug}
          // Offered only when Turva can open the minutes in parts, as a
          // document's Edit is.
          onEditMinutes={data.can_edit && blocks ? () => setEditing(true) : undefined}
        />
        {data.can_edit && !blocks && data.editing?.unavailable && (
          <BodyText>{data.editing.unavailable}</BodyText>
        )}
      </Stack>
    </Box>
  );
}
