/**
 * Where each highlight sits in a guide's screenshots, and what it asks the
 * reader to do.
 *
 * `just guide-screenshots` writes `highlights.json` as it takes the
 * pictures, from the same element each spec points at, so a retake keeps
 * each highlight on its element. A picture can have several, in order.
 */

import {
  isHighlightAction,
  isHighlightBox,
  type HighlightAction,
  type HighlightBox,
} from "@/components/highlight";
import HIGHLIGHTS from "./highlights.json";

/** One highlight in a guide's screenshot. */
export type GuideHighlight = { box: HighlightBox; action: HighlightAction };

/** Whether *value* is a recorded box with one of the four actions. */
export function isGuideHighlight(
  value: unknown,
): value is HighlightBox & { action: HighlightAction } {
  return isHighlightBox(value) && isHighlightAction((value as { action?: unknown }).action);
}

/** Every recorded picture's highlights, by picture, from *recorded*. */
export function readHighlights(
  recorded: unknown,
): ReadonlyMap<string, readonly GuideHighlight[]> {
  if (typeof recorded !== "object" || recorded === null) {
    return new Map();
  }

  return new Map(
    Object.entries(recorded).flatMap(([image, boxes]) =>
      Array.isArray(boxes) && boxes.length > 0 && boxes.every(isGuideHighlight)
        ? [
            [
              image,
              boxes.map(({ x, y, width, height, action }) => ({
                box: { x, y, width, height },
                action,
              })),
            ] as const,
          ]
        : [],
    ),
  );
}

const RECORDED = readHighlights(HIGHLIGHTS);

/** The pictures that have highlights recorded. */
export const GUIDE_HIGHLIGHTED_IMAGES: readonly string[] = [...RECORDED.keys()];

/** The highlights in *image*, in order: none if the run recorded none. */
export function guideHighlights(image: string): readonly GuideHighlight[] {
  return RECORDED.get(image) ?? [];
}
