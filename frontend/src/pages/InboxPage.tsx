import { Box, Stack } from "@mantine/core";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";

import type { InboxAsk, InboxItem } from "../api/types";
import { useApiResource } from "../api/useApiResource";
import { IconAlertCircle } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import { NoticeModal } from "../components/notice-modal";
import { PageStateMessage } from "../components/page-message";
import { DataTableControlled, filterGroups, type FilterGroup } from "../components/tables";
import type { Column } from "../components/tables/DataTable";
import { PageHeader } from "../components/typography";
import { onInboxCountChanged } from "../lib/inbox";

const NOTHING = "Nothing is waiting for you.";

/** What each kind of row asks its person to do, in words. */
const ASKS: Record<InboxAsk, string> = {
  verify_evidence: "Verify evidence",
  evidence_returned: "Evidence returned",
  give_evidence: "Give evidence",
  waiting_for_cso: "Waiting for a CSO",
  give_evidence_again: "Give evidence again",
  evidence_verified: "Evidence verified",
  access_removed: "Access removed",
};

const TO_DO = "To do";
const DONE = "Done";

function regarding(item: InboxItem): string {
  // A row whose mitigation has gone from the file keeps only its ID.
  return item.title ? `${item.mitigation_id}: ${item.title}` : item.mitigation_id;
}

/** Whether the row's access has ended, so it opens nothing. */
function withoutAccess(item: InboxItem): boolean {
  return item.ask === "access_removed";
}

/** Where a row opens: the mitigation's page for a CSO's row, otherwise the member's own. */
function pageOf(item: InboxItem): string {
  const mitigation = `/safety-files/${item.slug}/mitigations/${item.mitigation_id}`;

  return item.opens === "mitigation" ? mitigation : `${mitigation}/member`;
}

const COLUMNS: Column<InboxItem>[] = [
  {
    header: "Ask",
    render: (item) => ASKS[item.ask],
    accessor: (item) => ASKS[item.ask],
  },
  {
    header: "Regarding",
    render: regarding,
    accessor: regarding,
  },
  {
    header: "Safety file",
    render: (item) => item.file_name,
    accessor: (item) => item.file_name,
  },
  {
    header: "From",
    render: (item) => item.sent_from,
    accessor: (item) => item.sent_from,
  },
];

const FILTER_GROUPS: FilterGroup<InboxItem>[] = [
  { key: "ask", label: "Ask", valueOf: (item) => ASKS[item.ask] },
  { key: "regarding", label: "Regarding", valueOf: regarding },
  { key: "file", label: "Safety file", valueOf: (item) => item.file_name },
  { key: "from", label: "From", valueOf: (item) => item.sent_from },
  {
    key: "to-do",
    label: "To do",
    valueOf: (item) => (item.to_do ? TO_DO : DONE),
    values: [TO_DO, DONE],
  },
];

/**
 * The inbox the ribbon's envelope opens: one list of everything the
 * signed-in person has been asked, newest first, in the server's order,
 * and nothing ever leaves it. For a CSO, each member's evidence (ADR
 * 0018), "Verify evidence" while it waits and then how it ended, opening
 * the mitigation's page. For a member, each mitigation given to them (ADR
 * 0015), whose Ask follows their evidence on it, opening their read of
 * it. A row still to do is drawn heavy, as an email client draws unread
 * mail, and the envelope counts exactly those rows. A row whose access has
 * ended stays, paler, as "Access removed", and pressing it only says so,
 * asking the server nothing. Search and a filter sit above it, as on
 * other lists.
 *
 * The list is fetched again whenever the envelope's count changes, so the
 * page and the envelope agree without a reload.
 */
export function InboxPage() {
  const navigate = useNavigate();
  // The row whose pop-up is open, kept while it closes so its words stay.
  const [noAccess, setNoAccess] = useState<InboxItem | null>(null);
  const [noticeOpened, setNoticeOpened] = useState(false);
  const { data, error, refresh } = useApiResource<{ items: InboxItem[] }>("/inbox/items/");

  // When the envelope's count changes, such as a mitigation delegated while
  // this page is open, fetch the list again so the two agree. Quietly: the
  // list stays on screen until the new one arrives.
  useEffect(() => onInboxCountChanged(refresh), [refresh]);

  const items = data?.items ?? [];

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
        {!data && !error && <PageSpinner label="Loading your inbox" />}
        {data && (
          <DataTableControlled<InboxItem>
            data={items}
            {...filterGroups(items, FILTER_GROUPS)}
            filterLabel="Filter your inbox"
            filterAriaLabel="Filter your inbox"
            searchFields={(item) => [
              ASKS[item.ask],
              regarding(item),
              item.file_name,
              item.sent_from,
            ]}
            columns={COLUMNS}
            getRowKey={(item) =>
              `${item.opens}/${item.ask}/${item.slug}/${item.mitigation_id}/${item.sent_from}/${item.at}`
            }
            onRowClick={(item) => {
              if (withoutAccess(item)) {
                setNoAccess(item);
                setNoticeOpened(true);
              } else void navigate(pageOf(item));
            }}
            isToDo={(item) => item.to_do}
            isMuted={withoutAccess}
            label="Inbox"
            emptyMessage={NOTHING}
          />
        )}
        {noAccess && (
          <NoticeModal
            opened={noticeOpened}
            onClose={() => setNoticeOpened(false)}
            title={regarding(noAccess)}
            variant="info"
            status="You no longer have access"
            description={`${noAccess.mitigation_id} in ${noAccess.file_name} is no longer yours to open. This row stays in your inbox as a record.`}
          />
        )}
      </Stack>
    </Box>
  );
}
