/**
 * PageStateMessage Component
 *
 * A state message, such as "This safety file does not validate" or
 * "Linked hazard unavailable", drawn directly under the page's title
 * wherever on the page it is written. Write it where its condition is
 * worked out, as a page or component would have placed a `StateMessage`;
 * the card shows in the slot `PageHeader` provides, after the outcome of
 * anything the person just did. Several show in the order they appeared.
 *
 * It takes the same props as `StateMessage`, and draws one, with any
 * `recovery` link straight after it, outside the card. It is the
 * only way to: ESLint refuses `StateMessage` anywhere else, so no card
 * can sit lower on a page, out of sight below the fold.
 *
 * A card that appears while the title is scrolled out of view, such as
 * one after a button low on the page, scrolls the page up to the title,
 * so the title and the card both show, and the card takes focus. One that appears while the title is showing, as one that
 * arrives with the page's data does, only appears, so opening a page
 * never jumps or pulls a screen reader away.
 *
 * Outside a page, as in a component's story, it draws the card where it
 * is written. Inside a pop-up it throws in development and tests: the
 * page's title is behind the pop-up, and a pop-up keeps to small text.
 */

import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "@mantine/hooks";
import StateMessage from "@/components/message-cards/StateMessage";
import type { StateMessageProps } from "@/components/message-cards/StateMessage";
import { usePageStateSlot } from "./PageMessageContext";
import { useInPopUp } from "./InPopUp";
import { MESSAGE_CARD_FOCUS } from "./messageCardFocus";
import { scrollToTitle } from "./scrollToTitle";
import classes from "./PageStateMessage.module.css";

export interface PageStateMessageProps extends StateMessageProps {
  /**
   * A link that helps someone recover, such as one to the latest version,
   * shown straight after the card. It sits outside the card, because a
   * link's colour cannot be read on the card's coloured background.
   */
  recovery?: ReactNode;
  /**
   * A live role, for a failure. It goes round the card and any recovery
   * link together, as a `Box role="alert"` round them used to, so a screen
   * reader reads the whole message out, not only its title.
   */
  role?: StateMessageProps["role"];
}

/**
 * Whether the top of the element is out of sight: above the screen, below
 * it, or under the app's fixed ribbon, which covers the top of the page.
 */
function outOfView(element: HTMLElement): boolean {
  const ribbon = document.querySelector<HTMLElement>(".mantine-AppShell-header");
  const covered = ribbon ? ribbon.getBoundingClientRect().bottom : 0;
  const { top } = element.getBoundingClientRect();

  return top < covered || top > window.innerHeight;
}

export default function PageStateMessage({ recovery, role, ...props }: PageStateMessageProps) {
  const slot = usePageStateSlot();
  const inPopUp = useInPopUp();
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  // Checked as the card goes into the slot, before it is painted, so the
  // place it is measured from is where the person was looking.
  useLayoutEffect(() => {
    const card = ref.current;
    if (!slot || !card || !outOfView(slot)) return;

    card.focus({ preventScroll: true });
    const id = requestAnimationFrame(() => {
      scrollToTitle(card, reducedMotion ? "instant" : "smooth");
    });

    return () => cancelAnimationFrame(id);
  }, [slot, reducedMotion]);

  if (inPopUp && import.meta.env.DEV) {
    throw new Error(
      `PageStateMessage "${props.title}" is inside a pop-up. Its card would go under the page's title, ` +
        "behind the pop-up: say how it went in small text, as FormModal does.",
    );
  }

  if (!slot) {
    return (
      <div role={role} className={classes.card}>
        <StateMessage {...props} />
        {recovery}
      </div>
    );
  }

  return createPortal(
    <div
      ref={ref}
      role={role}
      tabIndex={-1}
      className={`${classes.card} ${MESSAGE_CARD_FOCUS}`}
      data-testid="page-state-message"
    >
      <StateMessage {...props} />
      {recovery}
    </div>,
    slot,
  );
}
