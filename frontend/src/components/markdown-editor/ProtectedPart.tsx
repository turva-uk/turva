/**
 * ProtectedPart Component
 *
 * A part of a document, or a whole narrative, that the editor keeps
 * exactly as stored because it cannot edit its formatting safely. Turva's
 * warning note sits above it, with "Unlock to edit" and, for a part of a
 * document, "Delete this part". Below, the part is drawn as a reader would
 * show it, never as Markdown.
 *
 * @example
 * ```tsx
 * <ProtectedPart text={block.text} reading={block.structure} onUnlock={unlock} />
 * ```
 */

import { Box, Group, Stack } from "@mantine/core";
import { useMemo, useState } from "react";

import { ConfirmModal } from "@/components/confirm-modal";
import EllipsisMenu from "@/components/ellipsis-menu/EllipsisMenu";
import { IconAlertTriangle, IconTrash } from "@/components/icons/appIcons";
import { GuidanceNote, type GuidanceNoteAction } from "@/components/message-cards";
import { BodyText, MarkdownView } from "@/components/typography";
import { lostWords } from "./blocks";
import type { StructureNode } from "./structure";
import { UnlockConfirm } from "./UnlockedBlock";

export interface ProtectedPartProps {
  /** The part's stored text */
  text: string;
  /** What the part shows, as the file's readers read it: for naming the words unlocking would lose */
  reading: readonly StructureNode[];
  /** Read-only: the part is shown, and nothing is offered */
  readOnly?: boolean;
  /** Called once the person has confirmed they want to unlock the part */
  onUnlock: () => void;
  /** Called when the person deletes the part. Without it, no delete is offered. */
  onDelete?: () => void;
  /**
   * Called when the person chooses "Edit Markdown" from the part's "More"
   * menu. Without it, there is no menu: a narrative has none.
   */
  onEditMarkdown?: () => void;
}

/** The one item in a locked part's "More" menu, worded for technical people. */
export const EDIT_MARKDOWN = "Edit Markdown (for people who know Markdown)";

export default function ProtectedPart({
  text,
  reading,
  readOnly = false,
  onUnlock,
  onDelete,
  onEditMarkdown,
}: ProtectedPartProps) {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Worked out only once asked for: it reads the part into an editor.
  const lost = useMemo(() => (asking ? lostWords(text, reading) : []), [asking, text, reading]);
  const actions: GuidanceNoteAction[] = readOnly
    ? []
    : [
        { label: "Unlock to edit", onClick: () => setAsking(true) },
        ...(onDelete ? [{ label: "Delete this part", onClick: () => setDeleting(true) }] : []),
      ];

  return (
    <Stack gap="sm" data-testid="protected-part">
      <GuidanceNote
        icon={<IconAlertTriangle />}
        colour="warning"
        title="This part is locked"
        description={
          readOnly
            ? "Turva cannot edit its formatting safely, so it is kept exactly as it is."
            : "Turva cannot edit its formatting safely, so it is kept exactly as it is. You can unlock it to edit it."
        }
        action={actions}
      />
      {onEditMarkdown && !readOnly && (
        // Tucked away: unlocking is the way for everyone else.
        <Group justify="flex-end">
          <EllipsisMenu
            aria-label="More for this locked part"
            items={[{ label: EDIT_MARKDOWN, onClick: onEditMarkdown }]}
          />
        </Group>
      )}
      <Box>
        <MarkdownView source={text} />
      </Box>
      <UnlockConfirm
        opened={asking}
        lost={lost}
        onClose={() => setAsking(false)}
        onAccept={onUnlock}
      />
      {onDelete && (
        // Asked first: a deleted part cannot be brought back with undo.
        <ConfirmModal
          opened={deleting}
          onClose={() => setDeleting(false)}
          onAccept={onDelete}
          title="Delete this part?"
          acceptLabel="Delete this part"
          submittingLabel="Deleting…"
          icon={<IconTrash />}
        >
          <BodyText>
            The part is removed from your draft, and cannot be brought back with undo. Nothing
            is saved until you save the document.
          </BodyText>
        </ConfirmModal>
      )}
    </Stack>
  );
}
