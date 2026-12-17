/**
 * The pieces `useDirtyFormNavigation` renders as its guard: the browser's
 * own warning, and the link and back-button block. Use the hook, never
 * these directly; they live apart from it only so fast refresh works.
 *
 * @module DirtyFormGuards
 */

import { useContext, useEffect } from "react";
import { UNSAFE_DataRouterContext, useBlocker, useInRouterContext } from "react-router";

import DirtyFormNavigation from "./DirtyFormNavigation";
import { SAVE_IN_PROGRESS_MESSAGE } from "./messages";

interface GuardProps {
  unsaved: boolean;
  saving: boolean;
  isBusy?: () => boolean;
  allowed: () => boolean;
}

/** The browser's own warning, for typing an address, reloading or closing the tab. */
export function DepartureWarning({ unsaved, saving, isBusy, allowed }: GuardProps) {
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (allowed() || (!unsaved && !saving && !(isBusy?.() ?? false))) return;

      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warn);

    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved, saving, isBusy, allowed]);

  return null;
}

/**
 * Blocks a link or the back button only inside a data router. Inside any
 * other router it throws, rather than quietly dropping the protection.
 */
export function MaybeLinkBlocker(props: GuardProps & { onLeave?: () => void }) {
  const inRouter = useInRouterContext();
  const dataRouter = useContext(UNSAFE_DataRouterContext);

  if (inRouter && !dataRouter) {
    throw new Error(
      "Form navigation protection requires a data router (createBrowserRouter/createMemoryRouter).",
    );
  }
  if (!inRouter) return null;

  return <LinkBlocker {...props} />;
}

function LinkBlocker({
  unsaved,
  saving,
  isBusy,
  allowed,
  onLeave,
}: GuardProps & { onLeave?: () => void }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      (unsaved || saving || (isBusy?.() ?? false)) &&
      !allowed() &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
  );

  return (
    <DirtyFormNavigation
      blocker={blocker}
      onProceed={onLeave}
      message={saving ? SAVE_IN_PROGRESS_MESSAGE : undefined}
    />
  );
}
