/**
 * NarrativeField Component
 *
 * A hazard's or mitigation's narrative in its form, edited part by part
 * as a document is (ADR 0014). The editor opens on the parts Turva sent,
 * so a part it cannot show faithfully is locked on its own, and the rest
 * stays editable. A new record opens with no parts.
 *
 * After a save was refused because somebody saved first, the form passes
 * the `conflict` to reopen on, and the editor carries the person's parts
 * over onto the newer narrative for them to decide, as a document's
 * editor does (#260).
 *
 * When Turva cannot open the narrative for editing, the field shows it
 * read-only, with the reason, and the form saves its other fields with the
 * narrative left exactly as stored.
 *
 * @example
 * <NarrativeField parts={detail.narrative} stored={hazard.body} onDraftChange={setDraft} />
 */

import { Stack } from "@mantine/core";

import type { NarrativeParts } from "@/api/types";
import MarkdownEditor, { type DocumentDraft, PartSource } from "@/components/markdown-editor";
import type { DocumentConflict } from "@/components/markdown-editor/conflictEditing";
import { BodyText, BodyTextBold, ErrorMessage } from "@/components/typography";

export interface NarrativeFieldProps {
  /** The narrative's parts as the form opened them, or why it cannot be edited */
  parts: NarrativeParts;
  /** The narrative as stored, shown when it cannot be edited */
  stored: string;
  /** Called once the editor opens, and after every change */
  onDraftChange: (draft: DocumentDraft) => void;
  /** Read-only, as when editing rights have gone */
  readOnly?: boolean;
  /** The server's message about the narrative, shown under it */
  error?: string;
  /** The field's label. Defaults to "Additional narrative". */
  label?: string;
  /** The person's parts carried over onto a newer narrative, after a refused save */
  conflict?: DocumentConflict;
}

export default function NarrativeField({
  parts,
  stored,
  onDraftChange,
  readOnly = false,
  error,
  label = "Additional narrative",
  conflict,
}: NarrativeFieldProps) {
  return (
    <Stack gap="xs">
      {parts.blocks === null ? (
        <Stack gap="xs" data-testid="narrative-unavailable">
          <BodyTextBold>{label}</BodyTextBold>
          <BodyText>{parts.unavailable}</BodyText>
          {stored.trim() ? (
            // Locked whole, so shown as its raw text, never drawn.
            <PartSource text={stored} />
          ) : (
            <BodyText>There is no narrative.</BodyText>
          )}
        </Stack>
      ) : (
        <MarkdownEditor
          label={label}
          blocks={parts.blocks}
          marks={parts.marks ?? false}
          callouts={parts.callouts ?? true}
          readOnly={readOnly}
          onDraftChange={onDraftChange}
          conflict={conflict}
          tall
        />
      )}
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Stack>
  );
}
