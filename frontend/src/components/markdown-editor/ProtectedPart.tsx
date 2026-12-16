/**
 * ProtectedPart Component
 *
 * A part of a document, or a whole narrative, that the editor keeps
 * exactly as stored because it cannot edit its formatting safely. One card
 * holds Turva's note, "This part is locked" with a warning icon and why,
 * the buttons "Unlock to edit" and, for a part of a document, "Delete this
 * part", then the part in a grey box, drawn as a reader would show it,
 * never as Markdown.
 *
 * It is drawn as `FieldClash` is, which also shows something to deal
 * with and how: the info stripe down the card's left edge, a bold
 * heading, the explanation, and the text itself in a box of its own, so
 * Turva's words and the document's never run together.
 *
 * @example
 * ```tsx
 * <ProtectedPart text={block.text} reading={block.structure} onUnlock={unlock} />
 * ```
 */

import { Box, Group, Stack } from "@mantine/core";
import { useMemo, useState } from "react";

import { BaseCard } from "@/components/base-card";
import { SecondaryButton } from "@/components/button";
import { ConfirmModal } from "@/components/confirm-modal";
import Icon from "@/components/icons";
import { IconAlertTriangle, IconTrash } from "@/components/icons/appIcons";
import { BodyText, BodyTextBold, MarkdownView } from "@/components/typography";
import { statusColours } from "@/styles/semanticColours";
import { lostWords } from "./blocks";
import classes from "./LockedPart.module.css";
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
}

export default function ProtectedPart({
  text,
  reading,
  readOnly = false,
  onUnlock,
  onDelete,
}: ProtectedPartProps) {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // Worked out only once asked for: it reads the part into an editor.
  const lost = useMemo(() => (asking ? lostWords(text, reading) : []), [asking, text, reading]);

  return (
    <Box data-testid="protected-part">
      <BaseCard stripe="info">
        <Stack gap="xs">
          <Group gap="sm" wrap="nowrap" align="flex-start">
            {/* The heading says what the icon means. */}
            <Box className={classes.icon} c={statusColours.warning.fg} aria-hidden>
              <Icon icon={<IconAlertTriangle />} size="md" />
            </Box>
            <BodyTextBold>This part is locked</BodyTextBold>
          </Group>
          <BodyText>
            {readOnly
              ? "Turva cannot edit its formatting safely, so it is kept exactly as it is."
              : "Turva cannot edit its formatting safely, so it is kept exactly as it is. You can unlock it to edit it."}
          </BodyText>
          {!readOnly && (
            <Group gap="xs">
              <SecondaryButton onClick={() => setAsking(true)}>Unlock to edit</SecondaryButton>
              {onDelete && (
                <SecondaryButton onClick={() => setDeleting(true)}>
                  Delete this part
                </SecondaryButton>
              )}
            </Group>
          )}
          <Box className={classes.text} data-testid="locked-text">
            <MarkdownView source={text} />
          </Box>
        </Stack>
      </BaseCard>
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
    </Box>
  );
}
