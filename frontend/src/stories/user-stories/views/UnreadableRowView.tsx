/**
 * UnreadableRowView
 *
 * A view made up for the journey's user story 10, "CSO reads over import
 * from DCB0129": a row of the supplier's hazard table that Turva could not
 * read. It is kept with what Turva could see and why it stopped, and the
 * CSO acknowledges it with a note, so the review cannot be finished while
 * it is passed over.
 *
 * Made up, not a page: it lives in src/stories/, which app code never
 * imports, and it saves nothing.
 */

import { Stack } from "@mantine/core";
import { TextAreaField, TextField } from "@/components/form";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import { GuidanceNote } from "@/components/message-cards";
import { BodyText, PageHeader } from "@/components/typography";
import HighlightAround from "../HighlightAround";
import HighlightedButtonPair from "../HighlightedButtonPair";
import { SAMPLE_SOURCE, UNREADABLE, UNREADABLE_NOTE, LABEL_ROOM } from "./supplierHazardTable";

export default function UnreadableRowView() {
  return (
    <Stack gap={LABEL_ROOM}>
      <PageHeader
        title="The row Turva could not read"
        subtitle={`${SAMPLE_SOURCE.table}, row ${UNREADABLE.row}`}
      />
      <HighlightAround label="1. Read why Turva stopped">
        <GuidanceNote
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Turva could not read this row"
          description={`It shows "${UNREADABLE.excerpt}". Reason: ${UNREADABLE.reason}. Turva cannot tell which words belong to which column, so it made nothing of this row. Check it in the supplier's document.`}
        />
      </HighlightAround>

      <HighlightAround label="2. Write your note">
        <TextAreaField
          label="Your note"
          required
          description="Say what the row covers, and why it does or does not need a hazard."
          autosize
          defaultValue={UNREADABLE_NOTE}
        />
      </HighlightAround>
      <Stack>
        <TextField
          label="Hazards you added by hand from it"
          description="Leave this empty if you added none."
          defaultValue=""
        />
        <BodyText>
          Acknowledging it records your note in your name. The review cannot be finished while a
          row like this is waiting.
        </BodyText>
      </Stack>

      {/* The real ButtonPair, with the main button highlighted. Both do nothing. */}
      <HighlightedButtonPair acceptLabel="Acknowledge" label="3. Press to acknowledge" />
    </Stack>
  );
}
