/**
 * Where a highlight sits, and how its label stays on the picture.
 *
 * A box is a fraction of its picture's width and height, from its top left
 * corner, so a highlight stays on its element at any size.
 */

/** Where an element sits, as fractions of its picture's width and height. */
export type HighlightBox = { x: number; y: number; width: number; height: number };

/** Whether *value* is a box of four fractions, each from 0 to 1. */
export function isHighlightBox(value: unknown): value is HighlightBox {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const box = value as Record<string, unknown>;

  return ["x", "y", "width", "height"].every((side) => {
    const fraction = box[side];

    return typeof fraction === "number" && fraction >= 0 && fraction <= 1;
  });
}

/**
 * How far to slide a label of *width* pixels, centred at *centre* pixels
 * along a picture *picture* pixels wide, so it stays inside the picture.
 * Nothing, when it fits as it is.
 */
export function slideInside(centre: number, width: number, picture: number): number {
  const left = centre - width / 2;
  const inside = Math.min(Math.max(left, 0), Math.max(picture - width, 0));

  return inside - left;
}
