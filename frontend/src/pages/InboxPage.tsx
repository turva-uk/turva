import { Box, Stack } from "@mantine/core";
import { useEffect } from "react";
import { useNavigate } from "react-router";

import type { MitigationGivenToMe } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { NewBadge } from "../components/badge";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { DataTable } from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { EmptyState, Heading, PageHeader } from "../components/typography";
import { onInboxCountChanged } from "../lib/inbox";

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

/**
 * The inbox the ribbon's envelope opens: the mitigations the signed-in
 * person has been given to work on (ADR 0015), each opening the member's
 * read of it. Those not yet opened come first, marked New, in the server's
 * order. The list is fetched again whenever the envelope's count changes,
 * so the page and the envelope agree without a reload.
 */
export function InboxPage() {
  const navigate = useNavigate();
  const { data, error, refresh } = useApiResource<{ mitigations: MitigationGivenToMe[] }>(
    "/mitigations/given-to-me/",
  );

  // When the envelope's count changes, such as a mitigation delegated while
  // this page is open, fetch the list again so the two agree. Quietly: the
  // list stays on screen until the new one arrives.
  useEffect(() => onInboxCountChanged(refresh), [refresh]);

  return (
    <Box>
      <Stack>
        <PageHeader title="Inbox" />
        {error && (
          <Box role="alert">
            <StateMessage
              icon={<IconAlertCircle />}
              colour="alert"
              title="Could not load your inbox"
              description={error}
            />
          </Box>
        )}
        {!data && !error && <PageSpinner label="Loading your inbox" />}
        {data && data.mitigations.length === 0 && (
          <EmptyState>Nothing is waiting for you.</EmptyState>
        )}
        {data && data.mitigations.length > 0 && (
          <Stack gap="xs">
            <Heading>Mitigations given to you</Heading>
            <DataTable<MitigationGivenToMe>
              data={data.mitigations}
              columns={COLUMNS}
              getRowKey={(item) => `${item.slug}/${item.mitigation_id}`}
              onRowClick={(item) =>
                void navigate(
                  `/safety-files/${item.slug}/mitigations/${item.mitigation_id}/member`,
                )
              }
              label="Mitigations given to you"
              emptyMessage="Nothing is waiting for you."
            />
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
