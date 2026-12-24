/**
 * WorkshopDetail Component
 *
 * One clinical safety workshop, on its own page (ADR 0019): every detail
 * recorded, read-only, and its minutes. A recorded workshop is never
 * changed, so a wrong detail is put right by recording it again; the
 * minutes are a document, written and edited here.
 *
 * - **Each detail shows**, or "None given" where it was left out, so a
 *   reader can tell it was not recorded rather than lost.
 * - **The minutes are drawn as the file's documents are**, from the reading
 *   the server proved their save with, or the page says none are written.
 * - **Someone who may edit the file** is offered **Write minutes**, or
 *   **Edit minutes** once there are some. The page opens the editor.
 *
 * @example
 * ```tsx
 * <WorkshopDetail
 *   workshop={data.workshop}
 *   minutes={data.reading}
 *   slug={slug}
 *   onEditMinutes={data.can_edit ? () => setEditing(true) : undefined}
 * />
 * ```
 */

import { Group, List, Stack } from "@mantine/core";

import BaseCard from "@/components/base-card/BaseCard";
import { IconTextButton } from "@/components/button";
import { BodyText, BodyTextBold, Heading } from "@/components/typography";
import type { DocumentReading, WorkshopEntry } from "@/lib/safety";

import DocumentNodes from "./DocumentNodes";
import { dayText } from "./workshopText";

export interface WorkshopDetailProps {
  /** The workshop, as the server sent it. */
  workshop: WorkshopEntry;
  /** Its minutes as the page draws them, or null when none are written. */
  minutes: DocumentReading | null;
  /** The safety file's slug, for links in the minutes to the file's documents. */
  slug: string;
  /** Opens the minutes' editor. Given only to someone who may edit the file. */
  onEditMinutes?: () => void;
}

function Detail({ label, children }: { label: string; children: string }) {
  return (
    // Wraps as a whole, so a long value moves under its label on a narrow
    // screen rather than squeezing the label until it breaks mid-word.
    <Group gap="sm" align="flex-start">
      <BodyTextBold>{label}:</BodyTextBold>
      <BodyText>{children}</BodyText>
    </Group>
  );
}

export default function WorkshopDetail({
  workshop,
  minutes,
  slug,
  onEditMinutes,
}: WorkshopDetailProps) {
  const recordedAt = new Date(workshop.recorded_at).toLocaleString("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
  });

  return (
    <Stack gap="lg">
      <Stack gap="xs">
        <Detail label="Held on">{dayText(workshop.held_on)}</Detail>
        <Detail label="Next due by">
          {workshop.next_due_by ? dayText(workshop.next_due_by) : "None given"}
        </Detail>
        <Detail label="Recorded">{`By ${workshop.recorded_by_name}, ${recordedAt}`}</Detail>
      </Stack>

      <Stack component="section" aria-label="Attendees" gap="xs">
        <Heading>Attendees</Heading>
        {workshop.attendees.length === 0 ? (
          <BodyText>None given.</BodyText>
        ) : (
          <List>
            {workshop.attendees.map((name) => (
              <List.Item key={name}>
                <BodyText>{name}</BodyText>
              </List.Item>
            ))}
          </List>
        )}
      </Stack>

      <Stack component="section" aria-label="Minutes" gap="xs">
        <Heading>Minutes</Heading>
        {minutes === null ? (
          <BodyText>No minutes written yet.</BodyText>
        ) : (
          // In a card, so the minutes read as one contained document,
          // apart from the page's own headings.
          <BaseCard>
            <DocumentNodes document={minutes} slug={slug} />
          </BaseCard>
        )}
        {onEditMinutes && (
          <Group justify="flex-end">
            <IconTextButton
              icon="pencil"
              label={minutes === null ? "Write minutes" : "Edit minutes"}
              onClick={onEditMinutes}
            />
          </Group>
        )}
      </Stack>
    </Stack>
  );
}
