/**
 * Highlight
 *
 * A red, round-cornered card over part of a screenshot, pointing at what
 * the reader should look at or press, with an optional label in red text
 * centred above it. Its inside is a light grey wash, so the element beneath
 * still shows.
 * Pressing it hides it for ten seconds, to see what it covers, as its
 * tooltip says.
 *
 * It sits over the picture by fractions of its width and height, so it
 * stays on the element at any size. It is drawn only over a screenshot,
 * in a user story or a guide, never over a live page, so its red cannot be
 * read as a field's error.
 *
 * A guide gives each highlight an `action`, which sets its label: "Press
 * this", "Type here" and the rest, so one instruction always reads the
 * same way. A user story can give a free `label` instead.
 */

import { UnstyledButton } from "@mantine/core";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import AppTooltip from "@/components/tooltip/AppTooltip";
import { ACTION_LABELS, type HighlightAction } from "./actions";
import { slideInside, type HighlightBox } from "./box";
import classes from "./Highlight.module.css";

/** How long pressing the highlight hides it, in milliseconds. */
export const HIDE_FOR_MS = 10_000;

/** What the tooltip says on hovering over the card. */
export const HIDE_HINT = "Click to hide for 10 seconds";

/** How far the card stands out round the element, in pixels. */
const MARGIN = 8;

type Props = {
  /** Where the element sits in the picture */
  box: HighlightBox;
  /** A few words above the card: "Open this". Ignored when `action` is given */
  label?: string;
  /** What the reader does with the element, which sets the label */
  action?: HighlightAction;
  /** Draw the label on a white patch, where it has to sit over text */
  onWhite?: boolean;
};

/** A position *fraction* of the picture along, moved out by *offset* pixels. */
function at(fraction: number, offset: number): string {
  return `calc(${fraction * 100}% + ${offset}px)`;
}

/** The label, centred above the card, slid sideways only to stay on the picture. */
function Label({ text, onWhite = false }: { text: string; onWhite?: boolean }) {
  const label = useRef<HTMLSpanElement>(null);
  const [slide, setSlide] = useState(0);

  useLayoutEffect(() => {
    const span = label.current;
    const card = span?.parentElement;
    // The area the label must stay inside: the screenshot, or the made-up view.
    const picture = card?.closest<HTMLElement>("[data-highlight-area]") ?? card?.parentElement;

    if (!span || !card || !picture) return;

    function place(): void {
      if (!span || !card || !picture) return;

      const cardBox = card.getBoundingClientRect();
      const pictureBox = picture.getBoundingClientRect();
      const centre = cardBox.left + cardBox.width / 2 - pictureBox.left;

      setSlide(slideInside(centre, span.offsetWidth, pictureBox.width));
    }

    place();

    const observer = new ResizeObserver(place);
    observer.observe(picture);

    return () => observer.disconnect();
  }, [text]);

  return (
    <span
      ref={label}
      className={onWhite ? `${classes.label} ${classes.onWhite}` : classes.label}
      style={{ transform: `translateX(calc(-50% + ${slide}px))` }}
      aria-hidden="true"
    >
      {text}
    </span>
  );
}

export default function Highlight({ box, label, action, onWhite = false }: Props) {
  const [hidden, setHidden] = useState(false);
  // An empty label is no label, so a screen reader never hears an empty name.
  const shown = (action ? ACTION_LABELS[action] : label) || undefined;

  useEffect(() => {
    if (!hidden) return;

    const timer = setTimeout(() => setHidden(false), HIDE_FOR_MS);

    return () => clearTimeout(timer);
  }, [hidden]);

  if (hidden) {
    return null;
  }

  return (
    <AppTooltip label={HIDE_HINT} position="bottom">
      <UnstyledButton
        className={classes.highlight}
        style={{
          left: at(box.x, -MARGIN),
          top: at(box.y, -MARGIN),
          width: at(box.width, 2 * MARGIN),
          height: at(box.height, 2 * MARGIN),
        }}
        aria-label={`${shown ?? "Highlighted"}. Press to hide the highlight for ten seconds.`}
        onClick={() => setHidden(true)}
      >
        {shown && <Label text={shown} onWhite={onWhite} />}
      </UnstyledButton>
    </AppTooltip>
  );
}
