/**
 * useDirtyFormNavigation
 *
 * The one way Turva warns before unsaved work is lost. A page or form that
 * holds a draft, or has a save still being sent, calls this hook and
 * renders the `guard` it returns. Nothing else in Turva blocks leaving a
 * page: `Form` uses this hook too.
 *
 * It catches every way of leaving:
 *
 * - **A link inside Turva, or the back button**, with React Router's
 *   `useBlocker`, which shows the "Leave this page?" dialog,
 *   `DirtyFormNavigation`.
 * - **Typing an address, reloading or closing the tab**, which leave the
 *   app entirely, with the browser's own `beforeunload` warning. Browsers
 *   do not let a page reword it.
 * - **A cancel button**, through `confirmDiscard`, which asks "Discard
 *   your changes?" first when there is anything to lose.
 *
 * A successful save moves on without asking, through `afterSave`, but only
 * when nothing was typed after the save was sent. Fields stay editable
 * while a save is sent, so a page whose save answers after more was typed
 * stays put and says the newest edits are not saved.
 *
 * Blocking a link needs a data router (`createBrowserRouter` or
 * `createMemoryRouter`). Inside any other router the guard throws, so a
 * page that would quietly lose its protection fails in development
 * instead. With no router at all, as in a unit test, only the browser's
 * own warning is kept.
 *
 * @module useDirtyFormNavigation
 */

import { type ReactNode, useCallback, useRef, useState } from "react";

import { ConfirmModal } from "@/components/confirm-modal";
import { IconAlertTriangle } from "@/components/icons/appIcons";

import { DepartureWarning, MaybeLinkBlocker } from "./DirtyFormGuards";
import { DISCARD_MESSAGE, DISCARD_WHILE_SAVING_MESSAGE } from "./messages";

export interface DirtyFormNavigationOptions {
  /** The draft differs from what was opened. */
  unsaved: boolean;
  /** A save has been sent and has not answered yet. */
  saving: boolean;
  /**
   * A save has been pressed but its state has not rendered yet, such as
   * `Form`'s check before validation. Read when somebody tries to leave.
   */
  isBusy?: () => boolean;
  /** Runs just before the page is left through the dialog's "Leave page". */
  onLeave?: () => void;
  /** Turn the link block and the browser's warning off. Defaults to on. */
  enabled?: boolean;
}

export interface DirtyFormNavigationControls {
  /** Render this once, anywhere in the page or form. */
  guard: ReactNode;
  /** Run `go`, such as a deliberate `navigate`, with the guard lifted for that one move. */
  leaveWithoutAsking: (go: () => void) => void;
  /** Call on every change to the draft. */
  noteEdit: () => void;
  /** Call as a save is sent. */
  startSave: () => void;
  /** Whether anything was edited since `startSave`. */
  editedSinceSave: () => boolean;
  /**
   * After a successful save: run `go` without asking and return `true`,
   * unless something was edited since `startSave`. Then return `false`, so
   * the page stays and says the newest edits are not saved.
   */
  afterSave: (go: () => void) => boolean;
  /**
   * For a cancel button. Runs `discard` at once when nothing is unsaved
   * and no save is being sent; otherwise asks "Discard your changes?"
   * first. `description` names what will be thrown away. While a save is
   * being sent, the dialog says so instead, as leaving the page would.
   */
  confirmDiscard: (discard: () => void, description?: ReactNode) => void;
}

interface Discarding {
  discard: () => void;
  description: ReactNode;
}

/**
 * Warn before unsaved work is lost, by any way of leaving.
 *
 * @example
 * ```tsx
 * const leaving = useDirtyFormNavigation({ unsaved, saving });
 *
 * async function save() {
 *   leaving.startSave();
 *   await send();
 *   if (!leaving.afterSave(() => void navigate(savedPath))) setNewerEdits(true);
 * }
 *
 * return (
 *   <>
 *     <HazardForm onDraftChange={(dirty) => { leaving.noteEdit(); setUnsaved(dirty); }} />
 *     {leaving.guard}
 *   </>
 * );
 * ```
 */
export default function useDirtyFormNavigation({
  unsaved,
  saving,
  isBusy,
  onLeave,
  enabled = true,
}: DirtyFormNavigationOptions): DirtyFormNavigationControls {
  const allowedRef = useRef(false);
  const editsRef = useRef(0);
  const sentAtRef = useRef(0);
  const [discarding, setDiscarding] = useState<Discarding | null>(null);

  const allowed = useCallback(() => allowedRef.current, []);

  const leaveWithoutAsking = useCallback((go: () => void) => {
    allowedRef.current = true;

    try {
      go();
    } finally {
      allowedRef.current = false;
    }
  }, []);

  const noteEdit = useCallback(() => {
    editsRef.current += 1;
  }, []);

  const startSave = useCallback(() => {
    sentAtRef.current = editsRef.current;
  }, []);

  const editedSinceSave = useCallback(() => editsRef.current !== sentAtRef.current, []);

  const afterSave = useCallback(
    (go: () => void) => {
      if (editedSinceSave()) return false;

      leaveWithoutAsking(go);

      return true;
    },
    [editedSinceSave, leaveWithoutAsking],
  );

  const confirmDiscard = useCallback(
    (discard: () => void, description: ReactNode = DISCARD_MESSAGE) => {
      const busy = saving || (isBusy?.() ?? false);

      if (!unsaved && !busy) {
        leaveWithoutAsking(discard);
        return;
      }

      setDiscarding({
        discard,
        description: busy ? DISCARD_WHILE_SAVING_MESSAGE : description,
      });
    },
    [unsaved, saving, isBusy, leaveWithoutAsking],
  );

  const guard = (
    <>
      {enabled && (
        <DepartureWarning unsaved={unsaved} saving={saving} isBusy={isBusy} allowed={allowed} />
      )}
      {enabled && (
        <MaybeLinkBlocker
          unsaved={unsaved}
          saving={saving}
          isBusy={isBusy}
          allowed={allowed}
          onLeave={onLeave}
        />
      )}
      <ConfirmModal
        opened={discarding !== null}
        onClose={() => setDiscarding(null)}
        onAccept={() => {
          const chosen = discarding;

          setDiscarding(null);
          if (chosen) leaveWithoutAsking(chosen.discard);
        }}
        title="Discard your changes?"
        acceptLabel="Discard changes"
        cancelLabel="Keep editing"
        icon={<IconAlertTriangle />}
      >
        {discarding?.description}
      </ConfirmModal>
    </>
  );

  // Every function is stable across renders except `confirmDiscard`, which
  // reads `unsaved` and `saving`, so a caller may list them as effect dependencies.
  return {
    guard,
    leaveWithoutAsking,
    noteEdit,
    startSave,
    editedSinceSave,
    afterSave,
    confirmDiscard,
  };
}
