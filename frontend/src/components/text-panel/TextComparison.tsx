/**
 * TextComparison Component
 *
 * The original of a part above the copy being edited, then the tick box a
 * person must tick before the part is saved, and a button that puts the
 * original back, all in one card, so they read as belonging together.
 * The card has the info stripe down its left edge, as `FieldClash` and the
 * locked part's card do, since each shows something to deal with and how.
 * It is used where a part was unlocked to be edited, so
 * Turva cannot be sure the editor kept its layout: the person checks the
 * two copies against each other, and says so.
 *
 * It holds no state. The caller keeps whether the box is ticked, shows an
 * error when a save is tried with it unticked, and decides what putting
 * the original back means.
 *
 * @example
 * ```tsx
 * <TextComparison
 *   original={<MarkdownView>{stored}</MarkdownView>}
 *   edited={<NodeViewContent />}
 *   checked={checked}
 *   onCheckedChange={setChecked}
 *   error={tried && !checked ? "Check this part, then tick the box" : undefined}
 *   onPutBack={putBack}
 * />
 * ```
 */

import { Box, Group, Stack } from "@mantine/core";
import type { ReactNode } from "react";

import { BaseCard } from "@/components/base-card";
import { SecondaryButton } from "@/components/button";
import { CheckboxField } from "@/components/form";
import EditedTextPanel from "./EditedTextPanel";
import OriginalTextPanel from "./OriginalTextPanel";

export interface TextComparisonProps {
  /** The part as it is stored, shown read-only */
  original: ReactNode;
  /** The editor holding the person's copy */
  edited: ReactNode;
  /** Whether "I have checked this part" is ticked */
  checked: boolean;
  /** Called with the new state when the box is ticked or unticked */
  onCheckedChange: (checked: boolean) => void;
  /** Shown under the box, such as when a save was tried with it unticked */
  error?: string;
  /** Called when the person asks for the original back */
  onPutBack: () => void;
  /**
   * The box must be ticked before its form can be sent. The browser then
   * refuses to send the form, and moves to the box, while it is unticked.
   */
  required?: boolean;
  /** Read-only: the box cannot be changed, and the original cannot be put back */
  readOnly?: boolean;
}

export default function TextComparison({
  original,
  edited,
  checked,
  onCheckedChange,
  error,
  onPutBack,
  required = false,
  readOnly = false,
}: TextComparisonProps) {
  // Inside an editor, only the edited copy can be typed in: everything
  // round it is marked as not editable, which changes nothing elsewhere.
  return (
    <BaseCard stripe="info">
      <Stack gap="md">
        <Box contentEditable={false}>
          <OriginalTextPanel>{original}</OriginalTextPanel>
        </Box>
        <EditedTextPanel>{edited}</EditedTextPanel>
        <Group justify="space-between" align="flex-start" gap="md" contentEditable={false}>
          <CheckboxField
            label="I have checked this part"
            checked={checked}
            required={required}
            disabled={readOnly}
            onChange={(event) => onCheckedChange(event.currentTarget.checked)}
            error={error}
          />
          {!readOnly && (
            <SecondaryButton onClick={onPutBack}>Put back the original</SecondaryButton>
          )}
        </Group>
      </Stack>
    </BaseCard>
  );
}
