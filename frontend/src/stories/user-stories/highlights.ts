/**
 * Where each highlighted element sits in its screenshot.
 *
 * The screenshot run writes `highlights.json` as it takes the pictures,
 * from the same element the spec presses, so a retake keeps each highlight
 * on its element. A picture can have several, in order. Each box is a
 * fraction of the picture's width and height, from its top left corner.
 */

import HIGHLIGHTS from "./highlights.json";
import type { HighlightBox } from "@/components/highlight";

export type { HighlightBox };

/** Whether *value* is a box of four fractions. */
function isBox(value: unknown): value is HighlightBox {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const box = value as Record<string, unknown>;

  return ["x", "y", "width", "height"].every(
    (side) => typeof box[side] === "number" && box[side] >= 0 && box[side] <= 1,
  );
}

const BOXES: ReadonlyMap<string, readonly HighlightBox[]> = new Map(
  Object.entries(HIGHLIGHTS as Record<string, unknown>).flatMap(([image, boxes]) =>
    Array.isArray(boxes) && boxes.length > 0 && boxes.every(isBox)
      ? [[image, boxes as HighlightBox[]] as const]
      : [],
  ),
);

/** The images that have a highlight recorded. */
export const HIGHLIGHTED_IMAGES: readonly string[] = [...BOXES.keys()];

/** Where the highlights in *image* sit, in order: none if the run recorded none. */
export function highlightBoxes(image: string): readonly HighlightBox[] {
  return BOXES.get(image) ?? [];
}

/** Where *button* sits in *area*, as fractions of the area's size. */
export function buttonBox(button: DOMRect, area: DOMRect): HighlightBox | null {
  if (area.width <= 0 || area.height <= 0 || button.width <= 0 || button.height <= 0) {
    return null;
  }

  return {
    x: (button.left - area.left) / area.width,
    y: (button.top - area.top) / area.height,
    width: button.width / area.width,
    height: button.height / area.height,
  };
}
