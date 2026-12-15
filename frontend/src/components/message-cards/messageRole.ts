/**
 * The live role a message card can take.
 *
 * `alert` makes a screen reader break in to read the message: for a
 * failure, or a message that appears while somebody is working. `status`
 * waits until the reader is quiet. A message already there as the page
 * opens takes neither, so it does not interrupt every visit.
 */
export type MessageRole = "alert" | "status";
