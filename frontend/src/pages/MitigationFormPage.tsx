import { Box, Stack } from "@mantine/core";
import { useEffect, useState } from "react";
import type { FieldPath } from "react-hook-form";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { ApiError } from "../api/client";
import { useSession } from "../auth/useSession";
import type { Hazard, Mitigation, MitigationOptions, SafetyFile } from "../api/types";
import { FormStatus } from "../components/form/Form";
import {
  EditorIntegrityAlert,
  type EditorIntegrityFailure,
} from "../components/markdown-editor";
import { IconAlertCircle, IconAlertTriangle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { usePageSublink } from "../components/navigation";
import MitigationForm from "../components/safety/MitigationForm";
import { BodyText, PageHeader } from "../components/typography";
import type { PageMessageInput } from "../components/page-message";
import { NEWER_EDITS_NOT_SAVED, useDirtyFormNavigation } from "../components/warnings";
import { apiFailure } from "../lib/forms";
import {
  addMitigation,
  blankMitigation,
  getFile,
  getMitigation,
  hazardVersion,
  mitigationOptions,
  narrativePartsOf,
  NEW_NARRATIVE,
  updateMitigation,
  type MitigationInput,
  type NarrativeParts,
} from "../lib/safety";

/** The fields the server may name in a refused save. */
const FIELDS: readonly FieldPath<MitigationInput>[] = [
  "title",
  "owner",
  "status",
  "control_type",
  "hazards",
  "evidence",
  "narrative",
];

/** What the form opens on: the file, the mitigation if editing, and the version read. */
interface Opened {
  file: SafetyFile;
  mitigation: Mitigation | null;
  hazards: Hazard[];
  head: string | null;
  /** Which version of the mitigation was read; none for a new one or an empty history */
  version?: string;
  /** The narrative's parts for the editor, or why it cannot be edited */
  narrative: NarrativeParts;
  canEdit: boolean;
  repositoryMissing: boolean;
}

export function MitigationFormPage({ editing = false }: { editing?: boolean }) {
  const { slug = "", mitigationId = "" } = useParams();
  const [query] = useSearchParams();
  return (
    <OpenedMitigationForm
      key={JSON.stringify([slug, mitigationId, editing, query.get("hazard")])}
      slug={slug}
      mitigationId={mitigationId}
      editing={editing}
    />
  );
}

function OpenedMitigationForm({
  slug,
  mitigationId,
  editing,
}: {
  slug: string;
  mitigationId: string;
  editing: boolean;
}) {
  const [query] = useSearchParams();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [options, setOptions] = useState<MitigationOptions | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const fail = (reason: unknown) => {
      if (controller.signal.aborted) return;
      setError(reason instanceof ApiError ? reason.message : "Something went wrong.");
    };

    const read = editing
      ? getMitigation(slug, mitigationId, controller.signal).then((detail) => ({
          file: detail.safety_file,
          mitigation: detail.mitigation,
          hazards: detail.hazards,
          head: detail.head_sha,
          version: hazardVersion(detail.history),
          narrative: narrativePartsOf(detail.narrative),
          canEdit: detail.can_edit,
          repositoryMissing: false,
        }))
      : getFile(slug, controller.signal).then((detail) => ({
          file: detail.safety_file,
          mitigation: null,
          hazards: detail.hazards ?? [],
          head: detail.head_sha ?? null,
          narrative: NEW_NARRATIVE,
          canEdit: detail.can_edit,
          repositoryMissing: detail.repository_missing,
        }));
    read
      .then((loaded) => {
        if (!controller.signal.aborted) setOpened(loaded);
      })
      .catch(fail);
    mitigationOptions(controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setOptions(loaded);
      })
      .catch(fail);

    return () => controller.abort();
  }, [editing, slug, mitigationId]);

  if (error) {
    return (
      <Notice title="Could not open the mitigation form" description={error} colour="alert" />
    );
  }
  if (!opened || !options) return <PageSpinner label="Loading the mitigation form" />;
  if (!opened.canEdit) {
    return (
      <Notice
        title="Read-only safety file"
        description="Only a verified legacy owner or a currently appointed, named file CSO may edit mitigations."
        colour="warning"
      />
    );
  }
  if (opened.repositoryMissing || !opened.head) {
    return (
      <Notice
        title="The repository version could not be read"
        description="No save is available. Ask an administrator to inspect it."
        colour="alert"
      />
    );
  }

  return (
    <MitigationEditor
      key={`${slug}:${mitigationId || "new"}`}
      file={opened.file}
      source={opened.mitigation}
      hazards={opened.hazards}
      head={opened.head}
      version={opened.version}
      narrative={opened.narrative}
      options={options}
      initialHazard={query.get("hazard")}
    />
  );
}

/** A page-level notice, read out as the page opens when it is an alert. */
function Notice({
  title,
  description,
  colour,
}: {
  title: string;
  description: string;
  colour: "alert" | "warning";
}) {
  const card = (
    <StateMessage
      icon={colour === "alert" ? <IconAlertCircle /> : <IconAlertTriangle />}
      colour={colour}
      title={title}
      description={description}
    />
  );

  return (
    <Stack>
      <PageHeader title="Mitigation" />
      {colour === "alert" ? <Box role="alert">{card}</Box> : card}
    </Stack>
  );
}

function MitigationEditor({
  file,
  source,
  hazards,
  head,
  version,
  narrative,
  options,
  initialHazard,
}: {
  file: SafetyFile;
  source: Mitigation | null;
  hazards: Hazard[];
  head: string;
  version?: string;
  narrative: NarrativeParts;
  options: MitigationOptions;
  initialHazard: string | null;
}) {
  const navigate = useNavigate();
  const { user } = useSession();
  // A new mitigation names the person recording it as responsible, and,
  // when opened from a hazard, links that hazard, as this page always has.
  const [blank] = useState(() =>
    blankMitigation(
      user?.email ?? "",
      hazards.filter((hazard) => hazard.id === initialHazard).map((hazard) => hazard.id),
    ),
  );
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Turva could not prove the narrative's save, in the browser or on the
  // server: nothing was saved, and the draft stays as it is (ADR 0014).
  const [refused, setRefused] = useState<EditorIntegrityFailure | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [unsaved, setUnsaved] = useState(false);
  // Where the saved mitigation is, when the save answered once more was
  // typed: the page stays, and the draft is never saved from here.
  const [savedBehind, setSavedBehind] = useState<string | null>(null);
  const leaving = useDirtyFormNavigation({ unsaved, saving });
  const latest = source
    ? `/safety-files/${file.slug}/mitigations/${source.id}`
    : `/safety-files/${file.slug}`;
  const filePath = `/safety-files/${file.slug}`;

  // The side bar shows where the form sits: the file, its mitigations, then
  // the mitigation being edited, which stays marked. A new mitigation has
  // no record yet, so "Mitigations" is marked instead.
  usePageSublink([
    { parent: "/safety-files", to: filePath, label: file.name },
    { parent: filePath, to: `${filePath}/mitigations`, label: "Mitigations" },
    ...(source
      ? [
          {
            parent: `${filePath}/mitigations`,
            to: `${filePath}/mitigations/${source.id}`,
            label: source.id,
          },
        ]
      : []),
  ]);

  async function save(input: MitigationInput) {
    // The version this form opened goes with every save, retries included.
    // A newer version is never fetched to make a stale judgement save.
    leaving.startSave();
    setSaving(true);
    setFailure(null);
    setRefused(null);
    setFieldErrors({});
    try {
      const saved = source
        ? await updateMitigation(file.slug, source.id, input, head)
        : await addMitigation(file.slug, input, head);
      const savedPath = `/safety-files/${file.slug}/mitigations/${saved.mitigation.id}`;
      const savedMessage = {
        flash: {
          variant: "success",
          title: "Mitigation saved",
          description: `${saved.mitigation.id} is saved.`,
        } satisfies PageMessageInput,
      };

      // Moves on only when nothing was typed after Save was pressed.
      if (!leaving.afterSave(() => void navigate(savedPath, { state: savedMessage }))) {
        setSavedBehind(savedPath);
      }
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setFailure("Something went wrong. Nothing was saved; try again.");
        return;
      }
      if (error.status === 422) {
        setRefused({ kind: "not-saved", detail: error.message });
        return;
      }
      const result = apiFailure<MitigationInput>(
        error,
        "Could not save the mitigation",
        FIELDS,
      );
      setFailure(
        typeof result.message.description === "string" && result.message.description
          ? result.message.description
          : "Nothing was saved.",
      );
      setFieldErrors(result.fieldErrors ?? {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <Box>
      <Stack gap="lg">
        <PageHeader title={source ? `Edit ${source.id}` : "Record a mitigation"} />
        {savedBehind && (
          <FormStatus
            variant="partial_success"
            title={NEWER_EDITS_NOT_SAVED}
            description="Turva saved the mitigation as it was when you pressed Save. What you typed after that is still here, but it is not saved. To keep it, open the saved mitigation and add it there."
            action={{ label: "Open the saved mitigation", href: savedBehind }}
          />
        )}
        {refused && <EditorIntegrityAlert failure={refused} />}
        {failure && (
          <FormStatus
            variant="error"
            title="Could not save the mitigation"
            description={failure}
            retainsDraft
            action={{ label: "Open latest version", href: latest }}
          />
        )}
        <BodyText>
          {file.name}. Save the whole form to record the evidence and both sides of its hazard
          links in one attributable version. Do not enter patient data.
        </BodyText>

        <BodyText>
          A save elsewhere in this safety file makes this form stale. Nothing saves until you
          choose Save mitigation.
        </BodyText>

        <MitigationForm
          initial={source ?? blank}
          hazards={hazards}
          options={options}
          onSubmit={(input) => void save(input)}
          onDraftChange={(changed) => {
            leaving.noteEdit();
            setUnsaved(changed);
          }}
          onCancel={() =>
            savedBehind
              ? leaving.confirmDiscard(
                  () => void navigate(savedBehind),
                  "What you typed after pressing Save will be thrown away. The mitigation was saved as it was when you pressed Save.",
                )
              : leaving.confirmDiscard(
                  () => void navigate(latest),
                  "Your changes to this mitigation will be thrown away. Nothing has been saved.",
                )
          }
          cancelLabel="Discard draft"
          saving={saving}
          readOnly={savedBehind !== null}
          readOnlyExplained
          fieldErrors={fieldErrors}
          version={version}
          reference={head}
          narrative={narrative}
          onNarrativeRefused={(why) => {
            setFailure(null);
            setRefused(why);
          }}
        />
        {leaving.guard}
      </Stack>
    </Box>
  );
}
