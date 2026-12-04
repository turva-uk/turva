/**
 * Where a link sits in a rendered email's frame, for EmailFrame to place
 * its highlight over it. For Storybook only.
 */

import type { HighlightBox } from "../user-stories/highlights";

/** A size, as the frame reports it in pixels. */
export interface Size {
  width: number;
  height: number;
}

/** Keep a fraction between 0 and 1. */
function clamp(fraction: number): number {
  return Math.min(Math.max(fraction, 0), 1);
}

/**
 * Where *element* sits, as fractions of the frame's outer size. The
 * element's box is measured inside the frame, so the frame's own border,
 * *border* pixels wide, is added before dividing.
 */
export function boxInFrame(element: DOMRect, frame: Size, border: number): HighlightBox | null {
  if (frame.width <= 0 || frame.height <= 0 || element.width <= 0 || element.height <= 0) {
    return null;
  }

  return {
    x: clamp((element.left + border) / frame.width),
    y: clamp((element.top + border) / frame.height),
    width: clamp(element.width / frame.width),
    height: clamp(element.height / frame.height),
  };
}

/** The first link in *doc* whose text is *text*, ignoring spaces round it. */
export function findLink(doc: Document, text: string): HTMLAnchorElement | null {
  return (
    [...doc.querySelectorAll("a")].find((link) => link.textContent?.trim() === text) ?? null
  );
}
