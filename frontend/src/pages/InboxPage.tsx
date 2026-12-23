import { Box, Stack } from "@mantine/core";
import { useEffect } from "react";
import { useNavigate } from "react-router";

import type {
  EvidenceReturned,
  EvidenceToDecide,
  InboxEvidence,
  MitigationGivenToMe,
} from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { NewBadge } from "../components/badge";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { PageStateMessage } from "../components/page-message";
import EvidenceStandingBadge from "../components/safety/EvidenceStandingBadge";
import { DataTable } from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { EmptyState, Heading, PageHeader } from "../components/typography";
import { onInboxCountChanged } from "../lib/inbox";

const NOTHING = "Nothing is waiting for you.";

const COLUMNS: Column<MitigationGivenToMe>[] = [
  {
    header: "Mitigation",
    // A delegation not yet opened is marked after the name, and the word,
    // not the badge's colour, says it is new. A fragment, so the table still
    // draws the cell as the row's button for a keyboard, named with both.
    render: (item) => (
      <>
        <span>{`${item.mitigation_id}: ${item.title}`}</span>
        {item.new && (
          <>
            {" "}
            <NewBadge />
          </>
        )}
      </>
    ),
    accessor: (item) => item.mitigation_id,
  },
  {
    header: "Safety file",
    render: (item) => item.file_name,
    accessor: (item) => item.file_name,
  },
];

const TO_DECIDE_COLUMNS: Column<EvidenceToDecide>[] = [
  {
    header: "Mitigation",
    render: (item) => `${item.mitigation_id}: ${item.title}`,
    accessor: (item) => item.mitigation_id,
  },
  {
    header: "Safety file",
    render: (item) => item.file_name,
    accessor: (item) => item.file_name,
  },
  {
    header: "Sent by",
    render: (item) => item.sent_by,
    accessor: (item) => item.sent_by,
  },
];

const RETURNED_COLUMNS: Column<EvidenceReturned>[] = [
  {
    header: "Mitigation",
    // Marked after the name, as a new delegation is, so the row's button
    // is named with the word as well as the mitigation.
    render: (item) => (
      <>
        <span>{`${item.mitigation_id}: ${item.title}`}</span>{" "}
        <EvidenceStandingBadge standing="returned" />
      </>
    ),
    accessor: (item) => item.mitigation_id,
  },
  {
    header: "Safety file",
    render: (item) => item.file_name,
    accessor: (item) => item.file_name,
  },
  {
    header: "Reason",
    render: (item) => item.reason,
    accessor: (item) => item.reason,
  },
];

/**
 * The inbox the ribbon's envelope opens: what is waiting on the signed-in
 * person. For a CSO, members' evidence waiting for them to verify or
 * return (ADR 0018), each opening the mitigation's page. For a member,
 * their evidence a CSO returned, until they send again, and the
 * mitigations they have been given to work on (ADR 0015), each opening
 * their read of it. Delegations not yet opened come first, marked New, in
 * the server's order. The lists are fetched again whenever the envelope's
 * count changes, so the page and the envelope agree without a reload.
 */
export function InboxPage() {
  const navigate = useNavigate();
  const given = useApiResource<{ mitigations: MitigationGivenToMe[] }>(
    "/mitigations/given-to-me/",
  );
  const evidence = useApiResource<InboxEvidence>("/inbox/evidence/");
  const refreshGiven = given.refresh;
  const refreshEvidence = evidence.refresh;

  // When the envelope's count changes, such as a mitigation delegated while
  // this page is open, fetch the lists again so the two agree. Quietly: the
  // lists stay on screen until the new ones arrive.
  useEffect(
    () =>
      onInboxCountChanged(() => {
        refreshGiven();
        refreshEvidence();
      }),
    [refreshGiven, refreshEvidence],
  );

  const error = given.error ?? evidence.error;
  const loaded = given.data && evidence.data;
  const mitigations = given.data?.mitigations ?? [];
  const toDecide = evidence.data?.to_decide ?? [];
  const returned = evidence.data?.returned ?? [];

  return (
    <Box>
      <Stack>
        <PageHeader title="Inbox" />
        {error && (
          <PageStateMessage
            role="alert"
            icon={<IconAlertCircle />}
            colour="alert"
            title="Could not load your inbox"
            description={error}
          />
        )}
        {!loaded && !error && <PageSpinner label="Loading your inbox" />}
        {loaded &&
          mitigations.length === 0 &&
          toDecide.length === 0 &&
          returned.length === 0 && <EmptyState>{NOTHING}</EmptyState>}
        {toDecide.length > 0 && (
          <Stack gap="xs">
            <Heading>Evidence to verify or return</Heading>
            <DataTable<EvidenceToDecide>
              data={toDecide}
              columns={TO_DECIDE_COLUMNS}
              getRowKey={(item) =>
                `${item.slug}/${item.mitigation_id}/${item.sent_by}/${item.sent_at}`
              }
              onRowClick={(item) =>
                void navigate(`/safety-files/${item.slug}/mitigations/${item.mitigation_id}`)
              }
              label="Evidence to verify or return"
              emptyMessage={NOTHING}
            />
          </Stack>
        )}
        {returned.length > 0 && (
          <Stack gap="xs">
            <Heading>Evidence returned to you</Heading>
            <DataTable<EvidenceReturned>
              data={returned}
              columns={RETURNED_COLUMNS}
              getRowKey={(item) => `${item.slug}/${item.mitigation_id}`}
              onRowClick={(item) =>
                void navigate(
                  `/safety-files/${item.slug}/mitigations/${item.mitigation_id}/member`,
                )
              }
              label="Evidence returned to you"
              emptyMessage={NOTHING}
            />
          </Stack>
        )}
        {mitigations.length > 0 && (
          <Stack gap="xs">
            <Heading>Mitigations given to you</Heading>
            <DataTable<MitigationGivenToMe>
              data={mitigations}
              columns={COLUMNS}
              getRowKey={(item) => `${item.slug}/${item.mitigation_id}`}
              onRowClick={(item) =>
                void navigate(
                  `/safety-files/${item.slug}/mitigations/${item.mitigation_id}/member`,
                )
              }
              label="Mitigations given to you"
              emptyMessage={NOTHING}
            />
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
