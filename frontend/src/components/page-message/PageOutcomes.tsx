/**
 * PageOutcomes Component
 *
 * Several messages a page or component writes together, such as a failed
 * save, a link to recover from it and the count of fields to check, drawn
 * under the page's title as one group, in the order they are written.
 *
 * A `FormStatus` draws under the title on its own, but each one goes in as
 * it appears. Two written one above the other can then land the other way
 * round, and a link written after one is left behind on the page. Inside
 * `PageOutcomes`, each `FormStatus` draws where it is written, and the
 * group goes under the title whole.
 *
 * Inside a pop-up, or with no slot, the group draws where it is written.
 *
 * @example
 * ```tsx
 * <PageOutcomes>
 *   {problems.status}
 *   {failure && <FormStatus variant="error" title="Could not save" description={failure} />}
 * </PageOutcomes>
 * ```
 */

/* eslint-disable react-refresh/only-export-components */

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { useInPopUp } from "./InPopUp";
import { usePageOutcomeSlot } from "./PageMessageContext";
import classes from "./PageMessageSlot.module.css";

const InPageOutcomesContext = createContext(false);

/** Whether the caller is inside a `PageOutcomes` group, already under the title. */
export function useInPageOutcomes(): boolean {
  return useContext(InPageOutcomesContext);
}

export interface PageOutcomesProps {
  /** The messages, in the order they show */
  children: ReactNode;
}

export default function PageOutcomes({ children }: PageOutcomesProps) {
  const slot = usePageOutcomeSlot();
  const inPopUp = useInPopUp();
  const nested = useInPageOutcomes();
  const group = (
    <InPageOutcomesContext.Provider value={true}>
      <div className={classes.messages}>{children}</div>
    </InPageOutcomesContext.Provider>
  );

  if (!slot || inPopUp || nested) {
    return group;
  }

  return createPortal(group, slot);
}
