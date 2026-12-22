import { Box, Stack } from "@mantine/core";
import { useNavigate } from "react-router";

import type { MitigationGivenToMe } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { StateMessage } from "../components/message-cards";
import { DataTable } from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { BodyText, EmptyState, Heading, PageHeader } from "../components/typography";

const COLUMNS: Column<MitigationGivenToMe>[] = [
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
  { header: "Status", render: (item) => item.status, accessor: (item) => item.status },
];

/**
 * The inbox the ribbon's envelope opens: the mitigations the signed-in
 * person has been given to work on (ADR 0015), each opening the member's
 * read of it.
 */
export function InboxPage() {
  const navigate = useNavigate();
  const { data, error } = useApiResource<{ mitigations: MitigationGivenToMe[] }>(
    "/mitigations/given-to-me/",
  );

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
            <BodyText>
              You can read each of these, and nothing else in its safety file.
            </BodyText>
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
