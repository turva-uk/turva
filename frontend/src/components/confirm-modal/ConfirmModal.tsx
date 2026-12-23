/**
 * ConfirmModal Component
 *
 * A reusable confirmation modal for destructive or irreversible actions.
 * Acts as a safety gate _before_ submission - not a post-action acknowledgement.
 *
 * It fades out reading exactly as it did while open. A page often clears
 * what the modal is about as it closes, such as the person whose access
 * was nearly removed, and the words would otherwise change in the moment
 * before the modal goes.
 *
 * @example
 * ```tsx
 * <ConfirmModal
 *   opened={showConfirm}
 *   onClose={() => setShowConfirm(false)}
 *   onAccept={handleRemoveStaff}
 *   title="Remove staff member"
 *   acceptLabel="Remove"
 *   icon={<IconAlertTriangle />}
 * >
 *   Are you sure you want to remove Dr Smith from this organisation?
 * </ConfirmModal>
 * ```
 */

import { Box, Stack, VisuallyHidden } from "@mantine/core";
import { PopUpModal } from "@/components/page-message";
import type { ReactElement, ReactNode } from "react";
import { Children, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import ButtonPair from "@/components/button/ButtonPair";
import ButtonPairRed from "@/components/button/ButtonPairRed";
import Heading from "@/components/typography/Heading";
import BodyText from "@/components/typography/BodyText";
import Icon from "@/components/icons/Icon";
import { statusColours } from "@/styles/semanticColours";

export interface ConfirmModalProps {
  /** Controls modal visibility */
  opened: boolean;
  /** Called on Cancel or Escape */
  onClose: () => void;
  /** Async-aware action handler; component manages loading state */
  onAccept: () => void | Promise<void>;
  /**
   * Message body. Plain text is set as a centred paragraph. Anything else,
   * such as a `Stack` of `BodyText`, is placed as it is, since a paragraph
   * cannot hold another paragraph or a block.
   */
  children: ReactNode;
  /** Bold centred heading between icon and message */
  title?: string;
  /** Accessible name when no visible title is supplied. */
  "aria-label"?: string;
  /** Red action button label */
  acceptLabel?: string;
  /** Label shown on accept button during async operation (e.g. "Booking…") */
  submittingLabel?: string;
  /** Outline button label */
  cancelLabel?: string;
  /** Centred icon above title/message */
  icon?: ReactElement;
  /** Use red (destructive) or blue (non-destructive) accept button. Defaults to true */
  destructive?: boolean;
  /**
   * A field the action needs, beneath the message: a password, say.
   * Kept out of `children`, which plain text sets as a paragraph.
   */
  field?: ReactNode;
}

/** What the modal says, kept from its last open moment while it fades out. */
interface Wording {
  children: ReactNode;
  title: string | undefined;
  ariaLabel: string;
  acceptLabel: string;
  submittingLabel: string;
  cancelLabel: string;
  icon: ReactElement | undefined;
  field: ReactNode;
}

export default function ConfirmModal({
  opened,
  onClose,
  onAccept,
  children,
  title,
  "aria-label": ariaLabel = "Confirm action",
  acceptLabel = "Confirm",
  submittingLabel = "Confirming\u2026",
  cancelLabel = "Cancel",
  icon,
  destructive = true,
  field,
}: ConfirmModalProps) {
  const live = useMemo<Wording>(
    () => ({
      children,
      title,
      ariaLabel,
      acceptLabel,
      submittingLabel,
      cancelLabel,
      icon,
      field,
    }),
    [children, title, ariaLabel, acceptLabel, submittingLabel, cancelLabel, icon, field],
  );
  // Taken as the modal closes itself, and shown while it fades out. A
  // parent that closes it some other way gets its own wording as it was.
  const [kept, setKept] = useState<Wording | null>(null);
  const shown = opened || kept === null ? live : kept;
  const [phase, setPhase] = useState<"idle" | "pending" | "accepted">("idle");
  const loading = phase !== "idle";
  const inFlightRef = useRef(false);
  const sessionRef = useRef(0);
  const mountedRef = useRef(false);

  // A parent can close/reopen the instance or unmount it while a request is
  // pending. Its completion belongs to the original opening only. Keep the
  // pending gate until it settles, even across an external close/reopen.
  useLayoutEffect(() => {
    mountedRef.current = true;
    sessionRef.current += 1;
    return () => {
      mountedRef.current = false;
      sessionRef.current += 1;
    };
  }, [opened]);

  const handleAccept = useCallback(async () => {
    if (!opened || loading || inFlightRef.current) return;
    inFlightRef.current = true;
    const session = sessionRef.current;
    setPhase("pending");
    let succeeded = false;
    try {
      await onAccept();
      succeeded = true;
    } catch {
      // Stay open - caller handles error display
    } finally {
      inFlightRef.current = false;
    }
    if (!mountedRef.current) return;
    if (!succeeded || session !== sessionRef.current) {
      setPhase("idle");
      return;
    }
    setPhase("accepted");
    setKept(live);
    onClose();
  }, [opened, loading, onAccept, onClose, live]);

  const handleClose = useCallback(() => {
    if (loading || inFlightRef.current) return;

    setKept(live);
    onClose();
  }, [loading, onClose, live]);

  // `loading` is left on after a successful accept, so the button does not
  // flick back to its resting label while the modal fades out. It must be
  // off again by the next time the modal opens, unless an earlier request
  // is still pending. The parent usually keeps the same instance mounted.
  //
  // Two resets, because the first has been missed before. This used to
  // hang off `onTransitionEnd`, which Mantine's Modal does not have: it
  // fell through to the DOM as the browser's `transitionend` event, and
  // that races the timer Mantine unmounts the modal on. When the unmount
  // won, or there was no animation at all (reduced motion), nothing
  // cleared `loading` and the button came back disabled, reading
  // "Confirming…", until the page was left.
  const handleExited = useCallback(() => {
    if (!inFlightRef.current) setPhase("idle");
  }, []);

  // Adjusted during render rather than in an effect, so the modal never
  // paints open with the stale state.
  const [wasOpened, setWasOpened] = useState(opened);
  if (opened !== wasOpened) {
    setWasOpened(opened);
    if (opened && phase === "accepted") setPhase("idle");
    if (opened) setKept(null);
  }

  const hasTitle = !!shown.title?.trim();

  // The dialog opens on its question, never on a button, so a key pressed
  // out of habit (Enter, Space) chooses nothing. Tab reaches the buttons
  // and Escape still cancels. The question is the visible title, or the
  // message when the title is hidden: focus never lands on something
  // nobody can see. A dialog with a field leaves the first focus to it.
  const opensOn = shown.field ? null : hasTitle ? "title" : "message";
  const firstFocus = { tabIndex: -1, "data-autofocus": true } as const;

  return (
    <PopUpModal
      opened={opened}
      onClose={handleClose}
      closeOnClickOutside={false}
      closeOnEscape={!loading}
      withCloseButton={false}
      centered
      size="lg"
      onExitTransitionEnd={handleExited}
    >
      <Stack gap="md" py="md">
        {shown.icon && (
          <Box ta="center" mb="calc(-1 * var(--mantine-spacing-xs))">
            {/* `fg`, not the alert fill: the fill is below 3:1 on a dark surface. */}
            <Icon icon={shown.icon} size="xl" colour={statusColours.alert.fg} />
          </Box>
        )}
        {/*
          Mantine's modal title, so the dialog is named by it
          (`aria-labelledby`) and a screen reader announces "Delete site,
          dialog" rather than an unnamed dialog. Drawn as a plain wrapper
          round our own heading, which stays the h2. A title-free dialog
          still needs this association: aria-label on Modal names its root
          wrapper, not the section with role="dialog".
        */}
        <PopUpModal.Title
          {...(opensOn === "title" ? firstFocus : {})}
          renderRoot={(props) =>
            hasTitle ? <div {...props} /> : <VisuallyHidden {...props} />
          }
        >
          {hasTitle ? (
            <Heading justify="centre">{shown.title}</Heading>
          ) : (
            shown.ariaLabel.trim() || "Confirm action"
          )}
        </PopUpModal.Title>
        <Box {...(opensOn === "message" ? firstFocus : {})}>
          {isPlainText(shown.children) ? (
            <BodyText justify="centre">{shown.children}</BodyText>
          ) : (
            shown.children
          )}
        </Box>
        {shown.field}
        {destructive ? (
          <ButtonPairRed
            onAccept={handleAccept}
            onCancel={handleClose}
            acceptLabel={shown.acceptLabel}
            submittingLabel={shown.submittingLabel}
            cancelLabel={shown.cancelLabel}
            acceptDisabled={loading}
            acceptLoading={loading}
            cancelDisabled={loading}
            justify="center"
          />
        ) : (
          <ButtonPair
            onAccept={handleAccept}
            onCancel={handleClose}
            acceptLabel={shown.acceptLabel}
            cancelLabel={shown.cancelLabel}
            acceptLoading={loading}
            acceptDisabled={loading}
            cancelDisabled={loading}
            justify="center"
          />
        )}
      </Stack>
    </PopUpModal>
  );
}

/**
 * Whether the message is only words, which a paragraph can hold. Text with
 * values in it, such as a name, counts: React passes it as several strings.
 */
function isPlainText(children: ReactNode): boolean {
  return Children.toArray(children).every(
    (child) => typeof child === "string" || typeof child === "number",
  );
}
