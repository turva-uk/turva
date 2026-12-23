/**
 * PageMessageSlot Component
 *
 * The place under the page's title for every message about the page: the
 * outcome of what the person just did first, from `PageMessageDisplay`
 * for one pushed from another page and from a form's `FormStatus`, then
 * the state messages `PageStateMessage` draws while a condition holds. `PageHeader` places it beneath the title. MainLayout places a
 * `fallback` one above the page content, which stays quiet while a
 * header is showing the messages, so a page with no header still has
 * them.
 *
 * The wrapper is marked `data-page-messages`, so a test can tell the
 * slot from the page around it.
 */

import { useOutcomeSlotRef, usePageMessage, useStateSlotRef } from "./PageMessageContext";
import PageMessageDisplay from "./PageMessageDisplay";
import classes from "./PageMessageSlot.module.css";

export interface PageMessageSlotProps {
  /** Show the messages only when no page header is showing them. */
  fallback?: boolean;
}

export default function PageMessageSlot({ fallback = false }: PageMessageSlotProps) {
  const { headerId } = usePageMessage();
  const stateSlotRef = useStateSlotRef();
  const outcomeSlotRef = useOutcomeSlotRef();

  if (fallback && headerId !== null) {
    return null;
  }

  return (
    <div className={classes.slot} data-page-messages="">
      <PageMessageDisplay />
      <div ref={outcomeSlotRef} className={classes.messages} />
      <div ref={stateSlotRef} className={classes.messages} />
    </div>
  );
}
