/** What leaving says while a save is still being sent. */
export const SAVE_IN_PROGRESS_MESSAGE =
  "A save is still in progress. Leaving does not cancel it, and any newer unsaved edits will be lost. Check the recorded version before submitting again. Leave this page?";

/** What a cancel button's confirmation says, unless the caller names the work. */
export const DISCARD_MESSAGE = "Your unsaved changes will be thrown away.";

/** What a cancel button's confirmation says while a save is still being sent. */
export const DISCARD_WHILE_SAVING_MESSAGE =
  "A save is still in progress. Discarding does not cancel it, and any newer unsaved edits will be lost. Check the recorded version before submitting again.";

/**
 * The title a page shows after a save that answered once more was typed:
 * the record was saved as it was when Save was pressed, and the newer edits
 * are still on screen, unsaved.
 */
export const NEWER_EDITS_NOT_SAVED = "Saved, but your newest edits are not";
