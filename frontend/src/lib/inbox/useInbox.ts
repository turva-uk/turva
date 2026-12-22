/**
 * useInbox
 *
 * How many things are waiting on the person signed in, for the envelope in
 * the top ribbon. It asks when the layout mounts, on each change of page,
 * when a page calls `inboxChanged()` after dealing with something, every
 * minute while the tab is visible, and at once when the tab comes back
 * into view. Nothing is asked while the tab is hidden: there is nobody to
 * show a count to, and coming back asks straight away. Not live: that
 * would need the server to push, over a connection Turva does not hold
 * open.
 *
 * When an answer differs from the one before it, it calls
 * `inboxCountChanged()`, so the inbox page, if it is open, fetches its list
 * again and the two agree. The first answer says nothing: the inbox page
 * fetched its own list as it opened.
 *
 * A failed fetch leaves the last answer in place and says nothing. The
 * envelope is on every page, and a count that cannot be fetched is not an
 * error worth interrupting whatever the page is for. The inbox page itself
 * still shows its list, or its error.
 */

import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

import {
  getInbox,
  INBOX_REFRESH_MS,
  inboxCountChanged,
  inboxTotal,
  onInboxChanged,
} from "./inbox";

/**
 * How many things are waiting on the person signed in.
 *
 * @param enabled - Whether to ask at all: only while the envelope shows.
 * @returns The count, or 0 while it is not enabled.
 */
export function useInbox(enabled: boolean): number {
  const { pathname } = useLocation();
  const [waiting, setWaiting] = useState(0);
  // Bumped to ask again: when a page says something has been dealt with,
  // each minute, and when the tab comes back into view.
  const [asked, setAsked] = useState(0);
  // The last answer, to tell whether a new one changed anything. Null until
  // the first arrives.
  const known = useRef<number | null>(null);

  useEffect(() => onInboxChanged(() => setAsked((n) => n + 1)), []);

  useEffect(() => {
    if (!enabled) return;

    // `visibilitychange` fires on hiding as well as on showing; the check
    // lets the showing through alone, and keeps the timer quiet while hidden.
    const askIfVisible = () => {
      if (document.visibilityState === "visible") setAsked((n) => n + 1);
    };
    const timer = window.setInterval(askIfVisible, INBOX_REFRESH_MS);
    document.addEventListener("visibilitychange", askIfVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", askIfVisible);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;

    // An older answer arriving after a newer question must not replace it.
    let current = true;
    const controller = new AbortController();
    getInbox(controller.signal)
      .then((answer) => {
        if (!current) return;

        const total = inboxTotal(answer);
        if (known.current !== null && known.current !== total) inboxCountChanged();
        known.current = total;
        setWaiting(total);
      })
      .catch(() => {
        // Left as it was. See the note at the top.
      });

    return () => {
      current = false;
      controller.abort();
    };
  }, [enabled, pathname, asked]);

  return enabled ? waiting : 0;
}
