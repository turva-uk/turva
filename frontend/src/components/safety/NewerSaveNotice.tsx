/**
 * NewerSaveNotice Component
 *
 * The message directly below a page's title when somebody saved a newer
 * version of the safety document, hazard or mitigation being edited. The
 * background check finds the save (`useNewerVersionCheck`). It says who
 * saved and when, or "you" when the save was the person's own from another
 * tab, that the draft is untouched, and what happens on save. Its link
 * opens the latest version in a new tab, so the draft stays open.
 *
 * It only warns: the save is still sent against the version opened, and a
 * refused save reopens on the newer version (ADR 0004).
 *
 * @example
 * ```tsx
 * <NewerSaveNotice
 *   save={newer}
 *   what="the hazard"
 *   onSave="record"
 *   latestHref={`/safety-files/${slug}/hazards/HAZ-001`}
 *   onDismiss={() => setDismissed(newer.short_sha)}
 * />
 * ```
 */

import type { SavedChange } from "@/api/types";
import { FormStatus } from "@/components/form/Form";
import { savedAt } from "./documentSaves";

/** What a save does with the newer version: a document's parts, or a record's fields. */
export type NewerSaveKind = "document" | "record";

export interface NewerSaveNoticeProps {
  /** The newer save the check found */
  save: SavedChange;
  /** What was saved, as it reads in a sentence, such as "the hazard" */
  what: string;
  /** Whether a document or a hazard or mitigation is being edited */
  onSave: NewerSaveKind;
  /** The latest version's page, opened in a new tab */
  latestHref: string;
  onDismiss: () => void;
}

const ON_SAVE: Readonly<Record<NewerSaveKind, string>> = {
  document: "When you save, Turva shows you each difference to decide.",
  record:
    "When you save, Turva shows you what changed and asks about anything you both changed.",
};

export default function NewerSaveNotice({
  save,
  what,
  onSave,
  latestHref,
  onDismiss,
}: NewerSaveNoticeProps) {
  const description = save.by_you ? (
    <>
      You saved {what} elsewhere, such as in another tab, on {savedAt(save)}. The changes on
      this page are still here, and that save has not been put into them. {ON_SAVE[onSave]}
    </>
  ) : (
    <>
      {save.author_name.trim() || "Somebody"} saved {what} on {savedAt(save)}. Your changes are
      still here, and none of theirs have been put into them. {ON_SAVE[onSave]}
    </>
  );

  return (
    <FormStatus
      variant="partial_success"
      title="A newer version was saved while you are editing"
      description={description}
      action={{ label: "Open the latest version", href: latestHref }}
      onDismiss={onDismiss}
      stayPut
    />
  );
}
