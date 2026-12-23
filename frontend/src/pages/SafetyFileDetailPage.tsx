/**
 * A safety file's pages: an overview, and a view for each of its parts.
 *
 * The overview shows the file's name and anything that needs attention,
 * then a card for each part: documents, team, hazards, mitigations, supplier
 * documents, workshops and the audit trail, and last the PDF download. Each card opens that part's own view,
 * at its own address, which the side bar names beneath the file. All of
 * them read the same `getFile` response, so a view shows exactly what the
 * overview counted.
 */

import { Box, SimpleGrid, Stack } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";

import { ApiError } from "../api/client";
import type {
  Mitigation,
  SafetyDocumentListing,
  SafetyFileDetail,
  WorkshopRecord,
} from "../api/types";
import type { FormSubmitResult } from "../components/form/Form";
import ActionCard from "../components/action-card";
import { ExtraButton } from "../components/button";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconClock,
  IconSettings,
  IconFileText,
  IconShieldCheck,
  IconShieldPlus,
  IconTrianglePlus2,
  IconUpload,
  IconUser,
} from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { GuidanceNote } from "../components/message-cards";
import { PageStateMessage } from "../components/page-message";
import { usePageSublink } from "../components/navigation";
import { useReplaceableMessage } from "../components/page-message";
import AuditTrailTable from "../components/safety/AuditTrailTable";
import PDFDownload from "../components/safety/PDFDownload";
import HazardTable from "../components/safety/HazardTable";
import MitigationStatusBadge from "../components/safety/MitigationStatusBadge";
import { savedAt, versionText } from "../components/safety/documentSaves";
import {
  CellLines,
  DataTableControlled,
  filterGroups,
  type FilterGroup,
} from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { BodyText, PageHeader } from "../components/typography";
import NdaBadge from "../components/safety/NdaBadge";
import WorkshopCard from "../components/safety/WorkshopCard";
import WorkshopRecordForm, {
  type WorkshopValues,
} from "../components/safety/WorkshopRecordForm";
import WorkshopTable from "../components/safety/WorkshopTable";
import { dayText } from "../components/safety/workshopText";
import { apiFailure } from "../lib/forms";
import {
  documentPath,
  getFile,
  isConflict,
  isNotFound,
  recordWorkshop,
  useWorkshops,
} from "../lib/safety";

const NOT_FOUND = "That safety file does not exist, or you do not have access to it.";

/** The parts of a file that have a view of their own. */
export type Part = "documents" | "hazards" | "mitigations" | "workshops" | "audit-trail";

const PART_TITLES: Record<Part, string> = {
  documents: "Documents",
  hazards: "Hazards",
  mitigations: "Mitigations",
  workshops: "Workshops",
  "audit-trail": "Audit trail",
};

/** "1 hazard", "3 hazards": a number with its noun, singular or plural. */
function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/** The mitigation columns. Each row opens the mitigation's own page. */
const mitigationColumns: Column<Mitigation>[] = [
  // Fixed widths for the short words, so "MIT-001" and "IMPLEMENTED" each
  // stay on one line rather than breaking at a hyphen or mid-word.
  {
    header: "ID",
    render: (mitigation) => mitigation.id,
    accessor: (m) => m.id,
    width: "7.5rem",
  },
  {
    header: "Mitigation",
    render: (mitigation) => mitigation.title,
    accessor: (mitigation) => mitigation.title,
  },
  {
    header: "Status",
    render: (m) => (m.status ? <MitigationStatusBadge status={m.status} /> : "Not recorded"),
    accessor: (m) => m.status,
    // Wide enough for "IMPLEMENTED", the longest status, in its badge.
    width: "12rem",
  },
  {
    header: "Control type",
    render: (m) => m.control_type,
    accessor: (m) => m.control_type,
    width: "10rem",
  },
  {
    header: "Hazards",
    // One to a line, with room for "HAZ-002", so a reference never breaks at
    // its hyphen.
    render: (mitigation) => <CellLines lines={mitigation.hazards} empty="Not linked" />,
    width: "7.5rem",
  },
];

/** Filter mitigations by where each stands and by the kind of control. */
const MITIGATION_FILTERS: FilterGroup<Mitigation>[] = [
  { key: "status", label: "Status", valueOf: (mitigation) => mitigation.status },
  { key: "control", label: "Control type", valueOf: (mitigation) => mitigation.control_type },
];

const documentColumns: Column<SafetyDocumentListing>[] = [
  {
    header: "Document",
    render: (document) => document.title,
    accessor: (document) => document.title,
  },
  {
    header: "Version",
    render: (document) => versionText(document.version),
    accessor: (document) => document.version,
  },
  {
    header: "Last updated",
    render: (document) => savedAt(document.last_changed),
    accessor: (document) =>
      document.last_changed && new Date(document.last_changed.committed_at),
  },
];

/**
 * Loads the file, names it in the side bar, and shows an error or a wait
 * until it arrives. A part's view names itself beneath the file, as the
 * file team page does.
 */
export function SafetyFileLoader({
  part,
  children,
}: {
  part?: Part;
  children: (detail: SafetyFileDetail) => ReactNode;
}) {
  const { slug = "" } = useParams<{ slug: string }>();

  // A new route must not show another file's evidence, warnings or actions,
  // even before effects run. Keep the opened resource keyed, like documents.
  return (
    <OpenedSafetyFile key={slug} slug={slug} part={part}>
      {children}
    </OpenedSafetyFile>
  );
}

function OpenedSafetyFile({
  slug,
  part,
  children,
}: {
  slug: string;
  part?: Part;
  children: (detail: SafetyFileDetail) => ReactNode;
}) {
  const [detail, setDetail] = useState<SafetyFileDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    getFile(slug, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) setDetail(loaded);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (isNotFound(reason)) setError(NOT_FOUND);
        else setError(reason instanceof ApiError ? reason.message : "Something went wrong.");
      });

    return () => controller.abort();
  }, [slug]);

  // The file names itself beneath "Safety files" in the side bar, in place
  // of a link back to the list, and a part's view beneath the file.
  const filePath = detail ? `/safety-files/${detail.safety_file.slug}` : "";
  usePageSublink(
    detail
      ? [
          { parent: "/safety-files", to: filePath, label: detail.safety_file.name },
          ...(part
            ? [{ parent: filePath, to: `${filePath}/${part}`, label: PART_TITLES[part] }]
            : []),
        ]
      : null,
  );

  if (error) {
    return (
      <Stack>
        <PageHeader title={part ? PART_TITLES[part] : "Safety file"} />
        <PageStateMessage
          role="alert"
          icon={<IconAlertCircle />}
          colour="alert"
          title="Could not load that safety file"
          description={error}
        />
      </Stack>
    );
  }
  if (detail === null) return <PageSpinner label="Loading the safety file" />;

  return <>{children(detail)}</>;
}

/** The alert for a file whose repository has gone from disk. */
function RepositoryMissing({ detail }: { detail: SafetyFileDetail }) {
  return (
    <PageStateMessage
      role="alert"
      icon={<IconAlertCircle />}
      colour="alert"
      title="The repository is not on disk"
      description={
        <>
          Turva expected to find it at {detail.repository_path}. The repository is the record
          and the database is only an index, so this is recoverable but needs a person: restore
          the repository from backup, then run <code>manage.py reindex_safety_files</code>. Do
          not delete this entry - it is the evidence that the safety file existed.
        </>
      }
    />
  );
}

/**
 * A part's view: its title, the file it belongs to, then its content. A
 * form that adds to the part, such as recording a workshop, gives its own
 * title. It adds no level to the side bar, which marks the part, as a new
 * mitigation's form marks "Mitigations".
 */
export function PartView({
  part,
  detail,
  title,
  children,
}: {
  part: Part;
  detail: SafetyFileDetail;
  title?: string;
  children: ReactNode;
}) {
  return (
    <Stack gap="lg">
      <PageHeader title={title ?? PART_TITLES[part]} subtitle={detail.safety_file.name} />
      <ValidationProblems detail={detail} />
      {detail.repository_missing ? <RepositoryMissing detail={detail} /> : children}
    </Stack>
  );
}

/** Direct evidence routes must not hide an invalid safety-file warning. */
function ValidationProblems({ detail }: { detail: SafetyFileDetail }) {
  if (!detail.problems?.length) return null;

  return (
    <PageStateMessage
      role="alert"
      icon={<IconAlertCircle />}
      colour="alert"
      title="This safety file does not validate"
      description={
        <Stack gap="sm">
          <ul>
            {detail.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
          <BodyText>
            This warning does not repair or remove records. A missing linked record cannot be
            opened or unlinked from its own page. Ask the file's CSO and the operator to review
            it; there is no repair action in this interface.
          </BodyText>
        </Stack>
      }
    />
  );
}

export function SafetyFileDetailPage() {
  return (
    <SafetyFileLoader>
      {/* A new file or version starts afresh, so one's failed download never
          shows on another. */}
      {(detail) => (
        <Overview key={`${detail.safety_file.slug} ${detail.head_sha}`} detail={detail} />
      )}
    </SafetyFileLoader>
  );
}

const SOURCES_PURPOSE = "the suppliers' DCB0129 safety cases this file relies on.";

/** The Supplier documents card's text, with the count when the server knows it. */
function sourcesSummary(sourceCount: number | null | undefined): string {
  if (sourceCount === 0) return `No supplier documents yet: ${SOURCES_PURPOSE}`;
  if (typeof sourceCount === "number") {
    return `${count(sourceCount, "supplier document")}: ${SOURCES_PURPOSE}`;
  }

  return `Suppliers' DCB0129 safety cases this file relies on.`;
}

/** "HAZ-001", "HAZ-001 and HAZ-002", "HAZ-001, HAZ-002 and HAZ-003". */
function named(ids: string[]): string {
  return ids.length < 2 ? ids.join("") : `${ids.slice(0, -1).join(", ")} and ${ids.at(-1)}`;
}

/**
 * Why go-live is blocked, naming the hazards at level 4 or 5 apart from
 * those with no residual assessment yet, which count as the highest risk.
 */
export function goLiveWarning(blocking: string[], unassessed: string[]): string {
  const waiting = blocking.filter((id) => unassessed.includes(id));
  const scored = blocking.filter((id) => !unassessed.includes(id));
  const parts: string[] = [];

  if (scored.length > 0)
    parts.push(
      `${named(scored)} ${scored.length === 1 ? "has" : "have"} a derived residual risk level of 4 or 5 and ${scored.length === 1 ? "is" : "are"} still open.`,
    );
  if (waiting.length > 0)
    parts.push(
      `${named(waiting)} ${waiting.length === 1 ? "has" : "have"} no residual assessment yet, so ${waiting.length === 1 ? "it counts" : "they count"} as the highest risk.`,
    );

  return parts.join(" ");
}

function Overview({ detail }: { detail: SafetyFileDetail }) {
  const navigate = useNavigate();
  // How preparing the PDF went, said under the title, so it is seen however
  // far down the card is. Each new try takes the last try's message away.
  const showPdfOutcome = useReplaceableMessage();
  const file = detail.safety_file;
  const path = `/safety-files/${file.slug}`;
  const hazards = detail.hazards ?? [];
  const blocking = detail.blocking ?? [];
  const open = hazards.filter((hazard) => hazard.status === "open").length;
  const team = detail.team;
  const workshops = useWorkshops(file.slug, Boolean(detail.repository_missing));

  const teamSummary = team
    ? `Accountable CSO: ${team.accountable.name} (${team.accountable.email}). ${team.organisation_name}, ${count(team.collaborators.length, "named CSO collaborator")}.`
    : `Owner-controlled file: ${file.owner_name}.`;
  // With nothing to list, the team goes straight to the upload. Only on a
  // file with a team, which the upload needs, and only when the count is
  // known: an unreadable record leaves it null.
  const uploadFirst = detail.can_edit && Boolean(team) && detail.source_count === 0;
  const teamButton = detail.can_manage_team
    ? team
      ? "Manage clinical safety team"
      : "Adopt into an organisation"
    : undefined;

  return (
    <Stack gap="lg">
      <PageHeader
        title={file.name}
        subtitle={`${file.standard_display} · ${file.organisation}`}
        action={file.under_nda ? <NdaBadge /> : undefined}
        actionAlign="center"
      />

      {detail.repository_missing ? (
        <RepositoryMissing detail={detail} />
      ) : (
        <>
          <ValidationProblems detail={detail} />

          {blocking.length > 0 && (
            // A quiet note rather than a filled alert: it names what to do
            // next, and the hazards view shows each one.
            <Box role="alert">
              <GuidanceNote
                icon={<IconAlertCircle />}
                colour="alert"
                title="Residual risk requires elimination before go-live"
                description={goLiveWarning(blocking, detail.unassessed_residual ?? [])}
              />
            </Box>
          )}
        </>
      )}

      <SimpleGrid cols={{ base: 1, md: 2 }}>
        {!detail.repository_missing && (
          <ActionCard
            icon={<IconFileText />}
            title="Documents"
            subtitle={`${count(detail.documents?.length ?? 0, "document")}, read-only views of the committed files.`}
            buttonLabel="Open documents"
            onClick={() => void navigate(`${path}/documents`)}
          />
        )}
        <ActionCard
          icon={<IconUser />}
          title="Clinical safety team"
          subtitle={teamSummary}
          buttonLabel={teamButton}
          onClick={teamButton ? () => void navigate(`${path}/team`) : undefined}
        />
        {!detail.repository_missing && (
          <>
            <ActionCard
              icon={<IconAlertTriangle />}
              title="Hazards"
              subtitle={`${count(hazards.length, "hazard")}, ${open} open, ${blocking.length} blocking go-live.`}
              buttonLabel="Open hazards"
              onClick={() => void navigate(`${path}/hazards`)}
            />
            <ActionCard
              icon={<IconShieldCheck />}
              title="Mitigations"
              subtitle={`${count(detail.mitigations?.length ?? 0, "mitigation")}, each linked to the hazards it controls.`}
              buttonLabel="Open mitigations"
              onClick={() => void navigate(`${path}/mitigations`)}
            />
            <ActionCard
              icon={<IconUpload />}
              title="Supplier documents"
              subtitle={sourcesSummary(detail.source_count)}
              buttonLabel={
                uploadFirst ? "Upload a supplier document" : "Open supplier documents"
              }
              onClick={() =>
                void navigate(uploadFirst ? `${path}/sources/new` : `${path}/sources`)
              }
            />
            {(workshops.record || workshops.error) && (
              <WorkshopCard
                record={workshops.record ?? { latest: null }}
                error={workshops.error}
                onOpen={() => void navigate(`${path}/workshops`)}
              />
            )}
            <ActionCard
              icon={<IconClock />}
              title="Audit trail"
              subtitle={`${count(detail.history?.length ?? 0, "recent change")}, showing up to the 10 most recent, each attributed to the person who made it.`}
              buttonLabel="Open audit trail"
              onClick={() => void navigate(`${path}/audit-trail`)}
            />
            {detail.head_sha && file.standard === "DCB0160" && (
              <PDFDownload
                slug={file.slug}
                head={detail.head_sha}
                onFailure={(reason) =>
                  showPdfOutcome(
                    reason === null
                      ? null
                      : {
                          variant: "error",
                          title: "Could not prepare the PDF",
                          description: reason,
                        },
                  )
                }
                onPrepared={(version) =>
                  showPdfOutcome(
                    version === null
                      ? null
                      : {
                          variant: "success",
                          title: "PDF prepared",
                          description: `PDF prepared for version ${version}. Check your browser downloads. It is a draft, not approval to deploy.`,
                        },
                  )
                }
              />
            )}
            {/* Last, and saying only what the page is for: the NDA setting
                is there when needed, but its use is not encouraged
                (ADR 0011). Only a file with a team has a setting to change. */}
            {team && (
              <ActionCard
                icon={<IconSettings />}
                title="Safety file settings"
                subtitle="Whether this file may be shared outside its clinical safety team."
                buttonLabel="Open settings"
                onClick={() => void navigate(`${path}/settings`)}
              />
            )}
          </>
        )}
      </SimpleGrid>
    </Stack>
  );
}

export function SafetyFileDocumentsPage() {
  const navigate = useNavigate();

  return (
    <SafetyFileLoader part="documents">
      {(detail) => (
        <PartView part="documents" detail={detail}>
          <BodyText>Document versions count saved changes, not approvals.</BodyText>
          <DataTableControlled<SafetyDocumentListing>
            data={detail.documents ?? []}
            columns={documentColumns}
            getRowKey={(document) => document.key}
            searchFields={(document) => [document.title]}
            onRowClick={(document) =>
              void navigate(documentPath(detail.safety_file.slug, document.key))
            }
            label="Safety documents"
            emptyMessage="No documents in this safety file."
          />
        </PartView>
      )}
    </SafetyFileLoader>
  );
}

export function SafetyFileHazardsPage() {
  const navigate = useNavigate();

  return (
    <SafetyFileLoader part="hazards">
      {(detail) => {
        const slug = detail.safety_file.slug;
        const recordHazard = () => void navigate(`/safety-files/${slug}/hazards/new`);

        return (
          <PartView part="hazards" detail={detail}>
            <HazardTable
              hazards={detail.hazards ?? []}
              label="Hazards recorded in this safety file"
              emptyMessage="No hazards recorded yet."
              onSelect={(hazard) => void navigate(`/safety-files/${slug}/hazards/${hazard.id}`)}
              action={
                detail.can_edit ? (
                  <ExtraButton
                    aria-label="Record a hazard"
                    icon={<IconTrianglePlus2 />}
                    onClick={recordHazard}
                  />
                ) : undefined
              }
              emptyAction={
                detail.can_edit ? (
                  <ActionCard
                    icon={<IconTrianglePlus2 />}
                    title="No hazards recorded yet"
                    buttonLabel="Record a hazard"
                    onClick={recordHazard}
                  />
                ) : undefined
              }
            />
            <BodyText>
              Risk level is derived from severity and likelihood by the storage layer. It is
              never entered.
            </BodyText>
          </PartView>
        );
      }}
    </SafetyFileLoader>
  );
}

export function SafetyFileMitigationsPage() {
  const navigate = useNavigate();

  return (
    <SafetyFileLoader part="mitigations">
      {(detail) => {
        const slug = detail.safety_file.slug;
        const mitigations = detail.mitigations ?? [];
        const recordMitigation = () => void navigate(`/safety-files/${slug}/mitigations/new`);

        return (
          <PartView part="mitigations" detail={detail}>
            <DataTableControlled<Mitigation>
              data={mitigations}
              {...filterGroups(mitigations, MITIGATION_FILTERS)}
              filterLabel="Filter mitigations"
              filterAriaLabel="Filter mitigations"
              searchFields={(mitigation) => [
                mitigation.id,
                mitigation.title,
                ...mitigation.hazards,
              ]}
              action={
                detail.can_edit ? (
                  <ExtraButton
                    aria-label="Record a mitigation"
                    icon={<IconShieldPlus />}
                    onClick={recordMitigation}
                  />
                ) : undefined
              }
              emptyAction={
                detail.can_edit ? (
                  <ActionCard
                    icon={<IconShieldPlus />}
                    title="No mitigations recorded yet"
                    subtitle="Each mitigation is linked to the hazards it controls."
                    buttonLabel="Record a mitigation"
                    onClick={recordMitigation}
                  />
                ) : undefined
              }
              columns={mitigationColumns}
              getRowKey={(mitigation) => mitigation.id}
              onRowClick={(mitigation) =>
                void navigate(`/safety-files/${slug}/mitigations/${mitigation.id}`)
              }
              label="Mitigations and their linked hazards"
              emptyMessage="No mitigations recorded yet."
            />
          </PartView>
        );
      }}
    </SafetyFileLoader>
  );
}

export function SafetyFileWorkshopsPage() {
  return (
    <SafetyFileLoader part="workshops">
      {(detail) => (
        <PartView part="workshops" detail={detail}>
          <Workshops detail={detail} />
        </PartView>
      )}
    </SafetyFileLoader>
  );
}

const WORKSHOP_CONFLICT =
  "Somebody changed this safety file after you opened it. Nothing was saved. Reload the page and try again.";

/**
 * Every workshop the file records, newest recorded first (ADR 0019). The
 * person who may record one is offered **Record a workshop**, which opens
 * the pop-up form over the list. A save sends the version read as
 * `expected_head`, and the save's answer, the workshops at the new version,
 * replaces the list, so the next save is made against it. A
 * failed read says so in place of the list, so it never reads as none
 * recorded.
 */
function Workshops({ detail }: { detail: SafetyFileDetail }) {
  const slug = detail.safety_file.slug;
  const { record, error, replace } = useWorkshops(slug);
  const [recording, setRecording] = useState(false);

  if (error) {
    return (
      <PageStateMessage
        role="alert"
        icon={<IconAlertCircle />}
        colour="alert"
        title="Could not read the workshops"
        description={error}
      />
    );
  }
  if (record === null) return <PageSpinner label="Loading the workshops" />;

  const expectedHead = record.head_sha;

  async function save(values: WorkshopValues): Promise<FormSubmitResult<WorkshopValues>> {
    let answered: WorkshopRecord;

    try {
      answered = await recordWorkshop(slug, {
        held_on: values.held_on,
        next_due_by: values.next_due_by || null,
        expected_head: expectedHead,
      });
    } catch (failed: unknown) {
      if (isConflict(failed)) {
        return {
          state: "error",
          message: { title: "Not recorded", description: WORKSHOP_CONFLICT },
        };
      }

      return apiFailure<WorkshopValues>(failed, "Not recorded", ["held_on", "next_due_by"]);
    }

    replace(answered);

    return {
      state: "success",
      message: {
        title: "Workshop recorded",
        description: `Held on ${dayText(values.held_on)}.`,
      },
    };
  }

  return (
    <>
      <BodyText>
        The days this file's clinical safety workshops were held. Turva does not hold workshops:
        it reminds the accountable CSO when one is due, until the next is recorded.
      </BodyText>
      <WorkshopTable
        workshops={record.workshops}
        onRecord={record.can_record ? () => setRecording(true) : undefined}
      />
      {record.can_record && (
        <WorkshopRecordForm
          opened={recording}
          onClose={() => setRecording(false)}
          onSubmit={save}
        />
      )}
    </>
  );
}

export function SafetyFileAuditTrailPage() {
  return (
    <SafetyFileLoader part="audit-trail">
      {(detail) => (
        <PartView part="audit-trail" detail={detail}>
          <BodyText>
            Every change is a commit attributed to the person who made it. This is the record a
            regulator or a court would examine.
          </BodyText>
          <AuditTrailTable history={detail.history ?? []} label="Change history" limit={10} />
        </PartView>
      )}
    </SafetyFileLoader>
  );
}
