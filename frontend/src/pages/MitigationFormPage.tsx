import { Box, Stack } from "@mantine/core";
import { useCallback, useEffect, useState } from "react";
import type { FieldPath } from "react-hook-form";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { ApiError } from "../api/client";
import { useSession } from "../auth/useSession";
import type {
  Hazard,
  Mitigation,
  MitigationDetail,
  MitigationOptions,
  SafetyFile,
  SavedChange,
} from "../api/types";
import { FormStatus, useProblemsStatus } from "../components/form/Form";
import NewerSaveNotice from "../components/safety/NewerSaveNotice";
import {
  EditorIntegrityAlert,
  type EditorIntegrityFailure,
} from "../components/markdown-editor";
import { IconAlertCircle, IconAlertTriangle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { PageOutcomes, PageStateMessage } from "../components/page-message";
import { usePageSublink } from "../components/navigation";
import type { DocumentConflict } from "../components/markdown-editor/conflictEditing";
import MitigationForm from "../components/safety/MitigationForm";
import { reopenNarrative } from "../components/safety/reopenNarrative";
import { useResponsiblePeople } from "../components/safety/useResponsiblePeople";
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
  isConflict,
  MITIGATION_FORM_FIELDS,
  mitigationInputFrom,
  mitigationOptions,
  narrativeChangedBy,
  narrativePartsOf,
  NEW_NARRATIVE,
  reopenedMessage,
  settleFields,
  updateMitigation,
  useNewerVersionCheck,
  type MitigationDraft,
  type MitigationFormField,
  type MitigationInput,
  type NarrativeParts,
  type Settlement,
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
    <PageStateMessage
      role={colour === "alert" ? "alert" : undefined}
      icon={colour === "alert" ? <IconAlertCircle /> : <IconAlertTriangle />}
      colour={colour}
      title={title}
      description={description}
    />
  );

  return (
    <Stack>
      <PageHeader title="Mitigation" />
      {card}
    </Stack>
  );
}

/** A newer save the background check found, and the version it was found against. */
interface NewerFound {
  head: string;
  save: SavedChange;
}

/** One save told apart from another, so a dismissed message stays dismissed. */
function saveKey(save: SavedChange): string {
  return `${save.short_sha} ${save.committed_at}`;
}

/** The version the form is open on: the one first opened, or a newer one it reopened on. */
interface OpenVersion {
  source: Mitigation | null;
  hazards: Hazard[];
  head: string;
  version?: string;
  narrative: NarrativeParts;
}

/** The form reopened on a newer version after a refused save, with the draft carried over. */
interface Reopening {
  initial: MitigationDraft;
  settlements: Settlement<MitigationDraft, MitigationFormField>[];
  narrativeConflict?: DocumentConflict;
  narrativeChanged?: { by: SavedChange | null };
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
  const responsible = useResponsiblePeople(file.slug);
  // A new mitigation names the person recording it as responsible, and,
  // when opened from a hazard, links that hazard, as this page always has.
  const [blank] = useState(() =>
    blankMitigation(
      user?.email ?? "",
      hazards.filter((hazard) => hazard.id === initialHazard).map((hazard) => hazard.id),
    ),
  );
  const [current, setCurrent] = useState<OpenVersion>({
    source,
    hazards,
    head,
    version,
    narrative,
  });
  const [reopened, setReopened] = useState<Reopening | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // How many fields need attention, after a press of Save that found
  // problems, said directly below the title.
  const problems = useProblemsStatus();
  // Turva could not prove the narrative's save, in the browser or on the
  // server: nothing was saved, and the draft stays as it is (ADR 0014).
  const [refused, setRefused] = useState<EditorIntegrityFailure | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<string, string>>>({});
  const [unsaved, setUnsaved] = useState(false);
  // Where the saved mitigation is, when the save answered once more was
  // typed: the page stays, and the draft is never saved from here.
  const [savedBehind, setSavedBehind] = useState<string | null>(null);
  const leaving = useDirtyFormNavigation({ unsaved, saving });
  // While the form is open on a recorded mitigation, ask now and then whether
  // somebody saved a newer version of it. Only a save that changed this
  // mitigation counts, not one to another record in the file. The answer is
  // kept with the version it was found against, so the line beside Save
  // goes once the form reopens on a newer one.
  const [newerFound, setNewerFound] = useState<NewerFound | null>(null);
  // The save whose message the person dismissed: the same save found again
  // stays quiet, and a later one speaks. The line beside Save stays.
  const [dismissedNewer, setDismissedNewer] = useState<string | null>(null);
  const askNewer = useCallback(
    async (signal: AbortSignal): Promise<NewerFound | null> => {
      if (!current.source) return null;

      const latest = await getMitigation(file.slug, current.source.id, signal, current.head);
      const commits = latest.changed_since?.commits ?? [];
      const save = commits[commits.length - 1];

      return save ? { head: current.head, save } : null;
    },
    [file.slug, current.source, current.head],
  );

  useNewerVersionCheck({
    enabled: current.source !== null,
    ask: askNewer,
    onNewer: setNewerFound,
  });

  // A newer save found against the version the form now holds: once the
  // form reopens on a newer one, it is gone.
  const newer = newerFound?.head === current.head ? newerFound.save : null;

  const latest = current.source
    ? `/safety-files/${file.slug}/mitigations/${current.source.id}`
    : `/safety-files/${file.slug}`;
  const filePath = `/safety-files/${file.slug}`;

  // The side bar shows where the form sits: the file, its mitigations, then
  // the mitigation being edited, which stays marked. A new mitigation has
  // no record yet, so "Mitigations" is marked instead.
  usePageSublink([
    { parent: "/safety-files", to: filePath, label: file.name },
    { parent: filePath, to: `${filePath}/mitigations`, label: "Mitigations" },
    ...(current.source
      ? [
          {
            parent: `${filePath}/mitigations`,
            to: `${filePath}/mitigations/${current.source.id}`,
            label: current.source.id,
          },
        ]
      : []),
  ]);

  // A save refused because somebody saved first: reopen the form on the
  // newer version with the draft carried over, as the hazard form does.
  // Any step that fails throws, saying why, and the draft stays as it is.
  async function reopen(opened: Mitigation, input: MitigationInput) {
    let newer: MitigationDetail;

    try {
      newer = await getMitigation(file.slug, opened.id, undefined, current.head);
    } catch (reason) {
      throw new Error(
        `Turva could not fetch the newer version${reason instanceof ApiError ? `: ${reason.message}` : "."}`,
        { cause: reason },
      );
    }

    if (!newer.can_edit) throw new Error("You can no longer edit this mitigation.");
    if (newer.head_sha === current.head) {
      throw new Error("Turva found no newer version than the one you opened.");
    }

    const changes = newer.changed_since;

    if (!changes)
      throw new Error("Turva could not say what changed since you opened the form.");

    const { narrative: sent, ...fields } = input;
    const settled = settleFields(
      MITIGATION_FORM_FIELDS,
      mitigationInputFrom(opened),
      { ...fields, body: newer.mitigation.body },
      mitigationInputFrom(newer.mitigation),
      changes,
    );
    const newerNarrative = narrativePartsOf(newer.narrative);
    let narrativeConflict: DocumentConflict | undefined;

    try {
      narrativeConflict = reopenNarrative(current.narrative, sent, newerNarrative, changes);
    } catch (reason) {
      throw new Error(
        `Turva could not compare your narrative with the newer one${reason instanceof Error ? `: ${reason.message}` : "."}`,
        { cause: reason },
      );
    }

    setCurrent({
      source: newer.mitigation,
      hazards: newer.hazards,
      head: newer.head_sha,
      version: hazardVersion(newer.history),
      narrative: newerNarrative,
    });
    setReopened({
      initial: settled.value,
      settlements: settled.settlements,
      narrativeConflict,
      narrativeChanged:
        sent === undefined && opened.body !== newer.mitigation.body
          ? { by: narrativeChangedBy(changes) }
          : undefined,
    });
  }

  async function save(input: MitigationInput) {
    // The version the form is open on goes with every save. When somebody
    // saved first, the form reopens on their version for the person to
    // settle, and saves against it only when they save again (ADR 0004).
    leaving.startSave();
    setSaving(true);
    setFailure(null);
    setRefused(null);
    problems.clear();
    setFieldErrors({});
    try {
      const saved = current.source
        ? await updateMitigation(file.slug, current.source.id, input, current.head)
        : await addMitigation(file.slug, input, current.head);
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
      // A new mitigation has no newer version to reopen on, so it keeps
      // the server's message below.
      if (current.source && isConflict(error)) {
        try {
          await reopen(current.source, input);
        } catch (reason) {
          setFailure(
            `Somebody saved a newer version first, and Turva could not reopen the form on it. ${reason instanceof Error ? reason.message : ""} Nothing was saved, and your draft is still here.`,
          );
        }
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
        <PageHeader
          title={current.source ? `Edit ${current.source.id}` : "Record a mitigation"}
        />
        <PageOutcomes>
          {savedBehind && (
            <FormStatus
              variant="partial_success"
              title={NEWER_EDITS_NOT_SAVED}
              description="Turva saved the mitigation as it was when you pressed Save. What you typed after that is still here, but it is not saved. To keep it, open the saved mitigation and add it there."
              action={{ label: "Open the saved mitigation", href: savedBehind }}
            />
          )}
          {reopened && (
            <FormStatus
              // A second reopening is said again.
              key={current.head}
              variant="error"
              {...reopenedMessage(
                reopened.narrativeConflict !== undefined ||
                  reopened.settlements.some((settlement) => settlement.kind === "clash"),
              )}
            />
          )}
          {newer && saveKey(newer) !== dismissedNewer && (
            <NewerSaveNotice
              save={newer}
              what="the mitigation"
              onSave="record"
              latestHref={latest}
              onDismiss={() => setDismissedNewer(saveKey(newer))}
            />
          )}
          {refused && <EditorIntegrityAlert failure={refused} />}
          {problems.status}
          {failure && (
            <FormStatus
              variant="error"
              title="Could not save the mitigation"
              description={failure}
              retainsDraft
              action={{ label: "Open latest version", href: latest }}
            />
          )}
        </PageOutcomes>
        <BodyText>
          {file.name}. Save the whole form to record the evidence and both sides of its hazard
          links in one attributable version. Do not enter patient data.
        </BodyText>

        <BodyText>
          A save elsewhere in this safety file makes this form stale. Nothing saves until you
          choose Save mitigation.
        </BodyText>

        <MitigationForm
          // A newer version is a new form: never the old one over new values.
          key={current.head}
          initial={reopened?.initial ?? current.source ?? blank}
          hazards={current.hazards}
          options={options}
          responsible={responsible}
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
          version={current.version}
          reference={current.head}
          narrative={current.narrative}
          settlements={reopened?.settlements}
          narrativeConflict={reopened?.narrativeConflict}
          narrativeChanged={reopened?.narrativeChanged}
          newerVersionSaved={newer !== null}
          onNarrativeRefused={(why) => {
            setFailure(null);
            setRefused(why);
          }}
          onProblems={(count, narrativeRefused) => {
            // One message about the press: the count replaces an earlier
            // failure, and a refusal the narrative no longer gives. A
            // refusal in the same press keeps the focus, above the count.
            setFailure(null);
            if (!narrativeRefused) setRefused(null);
            problems.report(count, { takesFocus: !narrativeRefused });
          }}
        />
        {leaving.guard}
      </Stack>
    </Box>
  );
}
