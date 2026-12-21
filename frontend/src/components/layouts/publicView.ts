/**
 * The public view: a public page looks the same whoever is signed in.
 *
 * A page's layout asks for it, not a list of routes, so a public page
 * added later follows the rule without anyone remembering to add it.
 * `WelcomeLayout` calls `usePublicView`, and while it is open
 * `MainLayout` draws no side bar, burger, drawer, inbox envelope or
 * "Signed in as" footer, as it does for somebody signed out.
 *
 * `MainLayout` counts the pages asking, rather than holding true or
 * false. Strict mode runs effects twice, and a route change can briefly
 * hold the old page and the new one together; with a single flag, the
 * first page to close would hand the other one the signed-in view.
 */

import { createContext, useContext, useLayoutEffect } from "react";

export interface PublicViewState {
  /** Ask for the public view; call what it returns to stop asking. */
  request: () => () => void;
}

export const PublicViewContext = createContext<PublicViewState | null>(null);

/**
 * Show the public view while the calling component is open. It does
 * nothing outside `MainLayout`, as in a story or a test of one page.
 */
export function usePublicView(): void {
  const request = useContext(PublicViewContext)?.request;

  // Before the browser paints, so the side bar never flashes up first.
  useLayoutEffect(() => {
    if (!request) return;

    return request();
  }, [request]);
}
