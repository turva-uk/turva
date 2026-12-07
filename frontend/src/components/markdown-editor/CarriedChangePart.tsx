/**
 * CarriedChangePart Component
 *
 * One of the person's own changes, carried over onto a newer version that
 * somebody else saved first. The person decides it before saving, with
 * "Keep", "Drop" or "Edit": one decision for this part alone, never a bulk
 * one. Once decided, it says what was decided, with "Change decision" to
 * undo that one decision.
 *
 * - **Keep** saves the change exactly as the person sent it.
 * - **Drop** keeps the newer version's text instead.
 * - **Edit** opens the change, with the text it replaces above it,
 *   read-only. Offered only when the editor can show the change formatted.
 *
 * Built on `ChangeMark`. Drawn inside the document editor by its view.
 *
 * @example
 * ```tsx
 * <CarriedChangePart
 *   decision="undecided"
 *   texts={["Your paragraph."]}
 *   replaced={["The paragraph you changed."]}
 *   canEdit
 *   onKeep={keep}
 *   onDrop={drop}
 *   onEdit={edit}
 *   onChangeDecision={undo}
 * />
 * ```
 */

import { Box, Button, Group, Stack } from "@mantine/core";
import type { ReactNode } from "react";

import { EditedTextPanel, OriginalTextPanel } from "@/components/text-panel";
import { BodyText, MarkdownView } from "@/components/typography";
import ChangeMark from "./ChangeMark";
import { CARRIED_LABELS, type Decision } from "./conflictEditing";

export interface CarriedChangePartProps {
  /** What the person has decided for this change so far */
  decision: Decision;
  /** The change's parts, as Markdown, as the person wrote them. Empty for a deletion. */
  texts: readonly string[];
  /** The newer version's parts the change replaces, as Markdown */
  replaced: readonly string[];
  /** Whether "Edit" is offered */
  canEdit: boolean;
  /** Read-only: the change is shown, and nothing is offered */
  readOnly?: boolean;
  onKeep: () => void;
  onDrop: () => void;
  onEdit: () => void;
  onChangeDecision: () => void;
  /** The editor's copy of the change, while the person edits it */
  children?: ReactNode;
}

export default function CarriedChangePart({
  decision,
  texts,
  replaced,
  canEdit,
  readOnly = false,
  onKeep,
  onDrop,
  onEdit,
  onChangeDecision,
  children,
}: CarriedChangePartProps) {
  return (
    <ChangeMark
      tone={decision === "kept" || decision === "dropped" ? "decided" : "mine"}
      label={CARRIED_LABELS[decision]}
    >
      <Box contentEditable={false}>
        <Stack gap="xs">
          {decision === "undecided" && (
            <BodyText>
              Keep your change, drop it to keep the newer version&apos;s text, or edit it.
            </BodyText>
          )}
          {decision === "dropped" && (
            <BodyText>The newer version&apos;s text is kept.</BodyText>
          )}
          {(decision === "undecided" || decision === "kept") && (
            <ChangeText texts={texts} replaced={replaced} />
          )}
          {decision === "dropped" && (
            <Texts texts={replaced} empty="The newer version has nothing here." />
          )}
          {decision === "edited" && (
            <OriginalTextPanel>
              <Texts texts={replaced} empty="Nothing: your change adds this part." />
            </OriginalTextPanel>
          )}
        </Stack>
      </Box>
      {decision === "edited" && <EditedTextPanel>{children}</EditedTextPanel>}
      {!readOnly && (
        <Group gap="xs" contentEditable={false}>
          {decision === "undecided" ? (
            <>
              <Button variant="outline" size="sm" onClick={onKeep}>
                Keep
              </Button>
              <Button variant="outline" size="sm" onClick={onDrop}>
                Drop
              </Button>
              {canEdit && (
                <Button variant="outline" size="sm" onClick={onEdit}>
                  Edit
                </Button>
              )}
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={onChangeDecision}>
              Change decision
            </Button>
          )}
        </Group>
      )}
    </ChangeMark>
  );
}

/** The person's change, or, for a deletion, what they deleted. */
function ChangeText({
  texts,
  replaced,
}: {
  texts: readonly string[];
  replaced: readonly string[];
}) {
  if (texts.length > 0) return <Texts texts={texts} empty="" />;

  return (
    <>
      <BodyText>You deleted this part.</BodyText>
      <OriginalTextPanel>
        <Texts texts={replaced} empty="" />
      </OriginalTextPanel>
    </>
  );
}

/** Parts of a document, as a reader sees them. */
function Texts({ texts, empty }: { texts: readonly string[]; empty: string }) {
  if (texts.length === 0) return <BodyText>{empty}</BodyText>;

  return (
    <Stack gap="xs">
      {texts.map((text, index) => (
        // Parts in a fixed order, never moved: the index is their name.
        <MarkdownView key={index} source={text} tables />
      ))}
    </Stack>
  );
}
