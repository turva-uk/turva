/**
 * Unlocking: the one way a person who does not know Markdown changes a
 * part Turva cannot edit safely.
 *
 * "Unlock to edit" asks first, in `UnlockConfirm`, naming any word the
 * editor cannot show. The part then opens as two copies: the original
 * above, read-only, in `OriginalCopy`, and the editor's copy below. A
 * save is refused until the person ticks "I have checked this part".
 *
 * @example
 * ```tsx
 * <UnlockConfirm
 *   opened={asking}
 *   lost={["Hello"]}
 *   onClose={() => setAsking(false)}
 *   onAccept={unlock}
 * />
 * ```
 */

import { Stack } from "@mantine/core";

import { ConfirmModal } from "@/components/confirm-modal";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import { BodyText, BodyTextBold, MarkdownView } from "@/components/typography";
import { useEditorMarks } from "./editorMarks";

export interface UnlockConfirmProps {
  /** Whether the pop-up is open */
  opened: boolean;
  /** The words unlocking would lose, from `lostWords` */
  lost: readonly string[];
  /** Called when the person cancels: the part stays locked */
  onClose: () => void;
  /** Called when the person chooses "Unlock and edit" */
  onAccept: () => void;
}

/** The warning before a locked part is unlocked. */
export function UnlockConfirm({ opened, lost, onClose, onAccept }: UnlockConfirmProps) {
  return (
    <ConfirmModal
      opened={opened}
      onClose={onClose}
      onAccept={onAccept}
      title="Unlock this part?"
      acceptLabel="Unlock and edit"
      submittingLabel="Unlocking…"
      icon={<IconAlertTriangle />}
      destructive={false}
    >
      <Stack gap="sm">
        <BodyText>
          This part uses formatting Turva cannot fully edit. If you change it, its layout may
          change too. Check it carefully before you save.
        </BodyText>
        <LostWords lost={lost} />
      </Stack>
    </ConfirmModal>
  );
}

export interface OriginalCopyProps {
  /** The part's stored text */
  text: string;
}

/**
 * The part as it is stored, drawn as a reader would show it. The edited
 * copy's label says what unlocking removed, so the words lost are named
 * only in the pop-up before unlocking, never again here.
 */
export function OriginalCopy({ text }: OriginalCopyProps) {
  const marks = useEditorMarks();

  return <MarkdownView source={text} callouts marks={marks} />;
}

function LostWords({ lost }: { lost: readonly string[] }) {
  if (lost.length === 0) return null;

  return (
    <Stack gap={4} data-testid="lost-words">
      <BodyText>These words cannot be shown in the editor and will be removed:</BodyText>
      <BodyTextBold>{lost.join(", ")}</BodyTextBold>
    </Stack>
  );
}
