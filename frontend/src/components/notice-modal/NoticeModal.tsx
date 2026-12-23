/**
 * NoticeModal Component
 *
 * A pop-up that only tells someone something, with one button to close
 * it: the heading names what it is about, then how things stand as text,
 * a small coloured icon beside a bold title and the explanation beneath,
 * as `FormModal` says how a send went, never a message card. It is a
 * `PopUpModal`, so a page message written inside it fails a test rather
 * than hiding behind it.
 *
 * It opens on its heading, so a key pressed out of habit chooses nothing,
 * and Escape closes it.
 *
 * @example
 * ```tsx
 * <NoticeModal
 *   opened={opened}
 *   onClose={close}
 *   title="MIT-001: Daily safety-netting report"
 *   variant="info"
 *   status="You no longer have access"
 *   description="This mitigation is no longer yours to open."
 * />
 * ```
 */

import { Stack } from "@mantine/core";
import type { ReactNode } from "react";

import ButtonPair from "@/components/button/ButtonPair";
import StatusLine from "@/components/message-cards/StatusLine";
import type { StatusLineVariant } from "@/components/message-cards/StatusLine";
import { PopUpModal } from "@/components/page-message";
import { Heading } from "@/components/typography";

export interface NoticeModalProps {
  /** Whether the pop-up is open */
  opened: boolean;
  /** Called on Close or Escape */
  onClose: () => void;
  /** The heading, which also names the dialog */
  title: string;
  /** Whether it is only for information, or needs attention */
  variant: StatusLineVariant;
  /** How things stand, in a few words */
  status: string;
  /** Why, or what it means */
  description?: ReactNode;
  /** The close button's label (defaults to "Close") */
  closeLabel?: string;
}

export default function NoticeModal({
  opened,
  onClose,
  title,
  variant,
  status,
  description,
  closeLabel = "Close",
}: NoticeModalProps) {
  return (
    <PopUpModal opened={opened} onClose={onClose} withCloseButton={false} centered size="lg">
      <Stack gap="md" py="md">
        {/*
          Mantine's modal title, so the dialog is named by it, drawn as a
          plain wrapper round our own heading, which stays the h2. Focus
          starts on it, never on the button.
        */}
        <PopUpModal.Title
          tabIndex={-1}
          data-autofocus
          renderRoot={(props) => <div {...props} />}
        >
          <Heading>{title}</Heading>
        </PopUpModal.Title>
        <StatusLine variant={variant} title={status} description={description} />
        <ButtonPair acceptLabel={closeLabel} onAccept={onClose} />
      </Stack>
    </PopUpModal>
  );
}
