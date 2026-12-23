/**
 * WorkshopCard Component
 *
 * A safety file's workshops, on its overview (ADR 0019). Turva does not
 * host or record workshops: people hold them, and the hazards they find go
 * in the hazard log. The file records only the day each was held, and
 * optionally the day the next is due by, so Turva knows when to remind the
 * accountable CSO to arrange one.
 *
 * - **The card says when the last workshop was held**, or that none is
 *   recorded, and when the next is due by if that was given.
 * - **Open workshops** opens the file's Workshops page, as the other cards
 *   on the overview open their own pages. Everyone who can read the file
 *   sees it. The accountable CSO, or the owner of a file without a team,
 *   records one from that page, never from the card.
 * - **When the workshops could not be read**, the card says so in red
 *   beneath it and offers nothing, so it never reads as none recorded.
 *
 * @example
 * ```tsx
 * <WorkshopCard record={workshops} onOpen={() => navigate(`${path}/workshops`)} />
 * ```
 */

import ActionCard from "@/components/action-card";
import { IconCalendar } from "@/components/icons/appIcons";
import { ErrorMessage } from "@/components/typography";
import type { WorkshopRecord } from "@/lib/safety";

import { workshopSummary } from "./workshopText";

export interface WorkshopCardProps {
  /** The file's workshops: the card shows the latest. */
  record: Pick<WorkshopRecord, "latest">;
  /** Opens the file's Workshops page. */
  onOpen: () => void;
  /** Why the workshops could not be read, when they could not. */
  error?: string | null;
}

export default function WorkshopCard({ record, onOpen, error = null }: WorkshopCardProps) {
  if (error) {
    // The reason sits inside the card, where the button would be, so it
    // stays with the part of the page it is about.
    return (
      <ActionCard
        icon={<IconCalendar />}
        title="Workshops"
        subtitle="The workshops recorded could not be read."
        action={
          <div role="alert">
            <ErrorMessage>{error}</ErrorMessage>
          </div>
        }
      />
    );
  }

  return (
    <ActionCard
      icon={<IconCalendar />}
      title="Workshops"
      subtitle={workshopSummary(record)}
      buttonLabel="Open workshops"
      onClick={onOpen}
    />
  );
}
