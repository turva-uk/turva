/**
 * InboxButton Component
 *
 * The envelope in the top ribbon: the way to the inbox, and how many
 * things are waiting on the person signed in. It is there whether or not
 * anything is waiting: an envelope that comes and goes is harder to find
 * when it matters than one that is always in the same place.
 *
 * `MainLayout` passes the count from `useInbox`, in `@/lib/inbox`. Nothing
 * is shown at zero. While anything is waiting the envelope turns the
 * ribbon's yellow, secondary 4, as the burger is, so the envelope itself
 * says there is work and not only the number at its corner.
 *
 * @example
 * ```tsx
 * <InboxButton label="Inbox" onClick={() => navigate("/inbox")} />
 * ```
 */

import { ActionIcon } from "@mantine/core";

import Icon from "@/components/icons/Icon";
import { IconMail } from "@/components/icons/appIcons";
import AppTooltip from "@/components/tooltip/AppTooltip";
import classes from "./InboxButton.module.css";

/** The envelope's colour while anything is waiting: at least 3:1 on the ribbon in both schemes. */
export const WAITING_COLOUR = "var(--mantine-color-secondary-4)";

export interface InboxButtonProps {
  /** What is behind the envelope, as a screen reader says it. The count is added to it. */
  label: string;
  /** How many things are waiting. Nothing is shown when there are none. */
  count?: number;
  /** Called when the envelope is pressed */
  onClick: () => void;
}

export default function InboxButton({ label, count = 0, onClick }: InboxButtonProps) {
  // The name carries the count, so a screen reader gets what the number
  // beside the envelope shows.
  const waiting = count > 0;
  const name = waiting ? `${label} (${count} waiting)` : label;

  return (
    <div className={classes.trigger}>
      <AppTooltip label={`Open ${label.toLowerCase()}`} position="bottom">
        <ActionIcon
          variant="transparent"
          className={classes.button}
          aria-label={name}
          onClick={onClick}
        >
          <Icon
            icon={<IconMail />}
            size="mlg"
            colour={waiting ? WAITING_COLOUR : "var(--mantine-color-white)"}
          />
        </ActionIcon>
      </AppTooltip>
      {waiting && (
        <span className={classes.count} data-testid="inbox-count">
          {count >= 10 ? "9+" : count}
        </span>
      )}
    </div>
  );
}
