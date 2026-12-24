/**
 * The page that records a clinical safety workshop (ADR 0019): the day it
 * was held, and optionally the day the next is due by, a title, who
 * attended and its minutes, all in one commit. It opens from the file's
 * Workshops page,
 * which the side bar marks while it is open, and goes back there once the
 * workshop is recorded, saying so under the title.
 *
 * The page reads the workshops for whether the reader may record one and
 * for the version to save against. Someone who may not sees why, with no
 * form, and the server refuses them anyway, so the page is never the
 * control. A save sends the version read as `expected_head`, and one
 * refused because somebody saved first keeps the dates as typed.
 */

import { useNavigate } from "react-router";

import type { SafetyFileDetail } from "../api/types";
import type { FormSubmitResult } from "../components/form/Form";
import { IconAlertCircle, IconLock } from "../components/icons/appIcons";
import { PageSpinner } from "../components/loading-spinner";
import type { SaveEntry } from "../components/markdown-editor/blocks";
import { PageStateMessage } from "../components/page-message";
import type { PageMessageInput } from "../components/page-message";
import WorkshopRecordForm, {
  type WorkshopValues,
} from "../components/safety/WorkshopRecordForm";
import { attendeeList, workshopName } from "../components/safety/workshopText";
import { apiFailure } from "../lib/forms";
import { isConflict, recordWorkshop, useWorkshops } from "../lib/safety";
import { PartView, SafetyFileLoader } from "./SafetyFileDetailPage";

const CONFLICT =
  "Somebody changed this safety file after you opened it. Nothing was saved. Reload the page and try again.";

export function WorkshopRecordPage() {
  return (
    <SafetyFileLoader part="workshops">
      {(detail) => (
        <PartView part="workshops" detail={detail} title="Record a workshop">
          <RecordWorkshop detail={detail} />
        </PartView>
      )}
    </SafetyFileLoader>
  );
}

function RecordWorkshop({ detail }: { detail: SafetyFileDetail }) {
  const navigate = useNavigate();
  const slug = detail.safety_file.slug;
  const workshopsPath = `/safety-files/${slug}/workshops`;
  const { record, error } = useWorkshops(slug);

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
  if (!record.can_record) {
    return (
      <PageStateMessage
        icon={<IconLock />}
        colour="info"
        title="You cannot record a workshop in this file"
        description="Only the file's accountable CSO records its workshops, or its owner when it has no clinical safety team."
      />
    );
  }

  const expectedHead = record.head_sha;

  async function save(
    values: WorkshopValues,
    minutes?: SaveEntry[],
  ): Promise<FormSubmitResult<WorkshopValues>> {
    try {
      await recordWorkshop(slug, {
        held_on: values.held_on,
        next_due_by: values.next_due_by || null,
        title: values.title.trim() || null,
        reason: null,
        reason_other: null,
        attendees: attendeeList(values.attendees, values.attendees_other),
        ...(minutes ? { minutes } : {}),
        expected_head: expectedHead,
      });
    } catch (failed: unknown) {
      if (isConflict(failed)) {
        return { state: "error", message: { title: "Not recorded", description: CONFLICT } };
      }

      return apiFailure<WorkshopValues>(failed, "Not recorded", [
        "held_on",
        "next_due_by",
        "title",
        "attendees",
      ]);
    }

    return { state: "success", message: { title: "Workshop recorded" } };
  }

  return (
    <WorkshopRecordForm
      onSubmit={save}
      attendeeNames={record.attendee_names}
      minutes={record.new_minutes ?? undefined}
      onSuccess={(values) => {
        const flash: PageMessageInput = {
          variant: "success",
          title: "Workshop recorded",
          description: `${workshopName({ title: values.title.trim() || null, held_on: values.held_on })}.`,
        };
        void navigate(workshopsPath, { state: { flash } });
      }}
      onCancel={() => void navigate(workshopsPath)}
    />
  );
}
