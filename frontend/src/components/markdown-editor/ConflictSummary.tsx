/**
 * ConflictSummary Component
 *
 * The line at the top of the document editor after a save met a newer
 * version: who saved it, and how many of the person's carried-over changes
 * still need a decision. The count is read out politely to a screen reader
 * as decisions are made. "Next decision" moves to the next change still to
 * decide.
 *
 * The editor keeps it in view as the person scrolls, in its toolbar.
 *
 * @example
 * ```tsx
 * <ConflictSummary commits={changes.commits} undecided={2} onNextDecision={next} />
 * ```
 */

import { Button, Group, Stack } from "@mantine/core";

import type { SavedChange } from "@/api/types";
import { BodyText, BodyTextBold } from "@/components/typography";
import { undecidedText, whoSaved } from "./conflictEditing";

export interface ConflictSummaryProps {
  /** The saves made after the person opened the document, oldest first */
  commits: readonly SavedChange[];
  /** How many carried-over changes still need a decision */
  undecided: number;
  /** Move to the next carried-over change still to decide */
  onNextDecision: () => void;
}

export default function ConflictSummary({
  commits,
  undecided,
  onNextDecision,
}: ConflictSummaryProps) {
  return (
    <Stack gap={4} data-conflict-summary="">
      <BodyTextBold>{whoSaved(commits)}</BodyTextBold>
      <BodyText>Coloured notes are from Turva. They are not part of the document.</BodyText>
      <Group gap="sm" justify="space-between">
        <div role="status">
          <BodyText>
            {undecided > 0
              ? undecidedText(undecided)
              : "Nothing of yours needs a decision. Read the changes, then save."}
          </BodyText>
        </div>
        {undecided > 0 && (
          <Button variant="outline" size="sm" onClick={onNextDecision}>
            Next decision
          </Button>
        )}
      </Group>
    </Stack>
  );
}
