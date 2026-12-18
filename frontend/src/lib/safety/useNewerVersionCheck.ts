/**
 * The check an open editor or form makes for a newer save.
 *
 * While somebody edits a safety document, a hazard or a mitigation, the
 * page asks the server now and then, and whenever they come back to the
 * tab or window, whether somebody else saved a newer version. It only
 * warns: every save is still sent against the version opened, and a save
 * refused because somebody saved first reopens on the newer version
 * (ADR 0004). So a check that fails says nothing, and missing one loses
 * nothing.
 */

import { useEffect, useRef } from "react";

/** How often an open editor or form asks whether somebody saved a newer version. */
export const NEWER_VERSION_CHECK_MS = 60_000;

export interface NewerVersionCheck<T> {
  /** Whether to check: only while an editor or form is open on a version */
  enabled: boolean;
  /**
   * Asks the server. Answers the newer save it found, or null when there
   * is none. A new function starts the check again, as when the page
   * holds a newer version, so the caller keeps it stable with `useCallback`.
   */
  ask: (signal: AbortSignal) => Promise<T | null>;
  /** Told of each newer save a check finds */
  onNewer: (found: T) => void;
}

/**
 * Ask every `NEWER_VERSION_CHECK_MS`, and when the tab is shown again or
 * the window gains focus, never while the tab is hidden. A check still
 * running when the next starts, or when the check stops, is aborted.
 */
export function useNewerVersionCheck<T>({ enabled, ask, onNewer }: NewerVersionCheck<T>): void {
  const tell = useRef(onNewer);

  useEffect(() => {
    tell.current = onNewer;
  }, [onNewer]);

  useEffect(() => {
    if (!enabled) return;

    let controller: AbortController | null = null;

    const check = () => {
      if (document.visibilityState === "hidden") return;

      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;

      ask(signal)
        .then((found) => {
          if (signal.aborted || found === null) return;
          tell.current(found);
        })
        .catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    const timer = setInterval(check, NEWER_VERSION_CHECK_MS);

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", check);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", check);
      controller?.abort();
    };
  }, [enabled, ask]);
}
