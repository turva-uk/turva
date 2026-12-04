/**
 * Takes one screenshot for a Storybook user story.
 *
 * `name` is the image's place beneath `public/user-stories/`, without its
 * `.png`: `someone-signs-in/01-the-sign-in-page`. The story's steps
 * name the same path.
 *
 * Given a `highlight`, it also records where each element sits in the
 * picture, as fractions of the picture's width and height, in
 * `src/stories/user-stories/highlights.json`. The step draws its highlight
 * there, so a retake keeps it on the element.
 */

import fs from "fs";
import path from "path";
import type { Locator, Page } from "@playwright/test";

const OUTPUT = "public/user-stories";

/** Where each highlighted element sits, by the picture it is in. */
const HIGHLIGHTS = "src/stories/user-stories/highlights.json";

/** A box as fractions of the picture's width and height, from its top left. */
type Box = { x: number; y: number; width: number; height: number };

type ShotOptions = {
  /** The element, or elements in order, to point at, such as the button to press */
  highlight?: Locator | readonly Locator[];
};

/** The width every screenshot is taken at, as the config sets. */
const WIDTH = 1280;

/** The shortest window a screenshot is taken in, so a short page is not cut. */
const MIN_HEIGHT = 800;

/** A fraction, to four places: enough for a pixel on a 2560 pixel picture. */
function fraction(value: number, whole: number): number {
  return Math.round((value / whole) * 10_000) / 10_000;
}

/** Where *highlight* sits in a window *height* pixels high. */
async function boxOf(highlight: Locator, height: number): Promise<Box> {
  const box = await highlight.boundingBox();

  if (box === null) {
    throw new Error("The element to highlight is not on the page.");
  }

  return {
    x: fraction(box.x, WIDTH),
    y: fraction(box.y, height),
    width: fraction(box.width, WIDTH),
    height: fraction(box.height, height),
  };
}

/** Records *boxes* for *image*, or takes its old ones away when there are none. */
function record(image: string, boxes: readonly Box[]): void {
  const highlights: Record<string, readonly Box[]> = fs.existsSync(HIGHLIGHTS)
    ? (JSON.parse(fs.readFileSync(HIGHLIGHTS, "utf8")) as Record<string, readonly Box[]>)
    : {};

  if (boxes.length === 0) {
    delete highlights[image];
  } else {
    highlights[image] = boxes;
  }

  const sorted = Object.fromEntries(
    Object.entries(highlights).sort(([a], [b]) => a.localeCompare(b, "en-GB")),
  );

  fs.writeFileSync(HIGHLIGHTS, `${JSON.stringify(sorted, null, 2)}\n`);
}

export async function shot(page: Page, name: string, options: ShotOptions = {}): Promise<void> {
  // Whatever was last hovered would be photographed lit up.
  await page.mouse.move(0, 0);

  // Fonts arrive after the first paint, and a screenshot taken before
  // them shows the fallback face.
  await page.evaluate(() => document.fonts.ready);

  // Grow the window to the whole page, so a long page is shown whole with
  // its footer at the foot. A `fullPage` capture would stitch the pinned
  // footer in where the window ended, across the middle of the page.
  const scrolled = await page.evaluate(() => document.documentElement.scrollHeight);
  const height = Math.max(scrolled, MIN_HEIGHT);

  await page.setViewportSize({ width: WIDTH, height });
  await page.waitForTimeout(200);

  const highlights = options.highlight === undefined ? [] : [options.highlight].flat();
  const boxes: Box[] = [];

  for (const highlight of highlights) {
    boxes.push(await boxOf(highlight, height));
  }

  await page.screenshot({
    path: path.join(OUTPUT, `${name}.png`),
    animations: "disabled",
  });
  record(`user-stories/${name}.png`, boxes);

  await page.setViewportSize({ width: WIDTH, height: MIN_HEIGHT });
}
