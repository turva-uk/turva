/** The history the API sends stops at this many changes. */
const HISTORY_LIMIT = 50;

/**
 * "2": which version of a hazard or mitigation this is, counting its
 * recorded changes from its history. A history cut at the limit may not be the whole story, so
 * it says so rather than give a number that could be too low. With no
 * history to count there is no version to give.
 */
export function hazardVersion(history: readonly unknown[]): string | undefined {
  if (history.length === 0) return undefined;

  return history.length >= HISTORY_LIMIT ? `${HISTORY_LIMIT} or later` : String(history.length);
}
