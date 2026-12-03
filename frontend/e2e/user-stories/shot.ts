/**
 * Takes one screenshot for a Storybook user story.
 *
 * `name` is the image's place beneath `public/user-stories/`, without its
 * `.png`: `cso-getting-started/01-create-an-account`. The story's steps
 * name the same path.
 */

import path from "path";
import type { Page } from "@playwright/test";

const OUTPUT = "public/user-stories";

/** The width every screenshot is taken at, as the config sets. */
const WIDTH = 1280;

/** The shortest window a screenshot is taken in, so a short page is not cut. */
const MIN_HEIGHT = 800;

export async function shot(page: Page, name: string): Promise<void> {
  // Whatever was last hovered would be photographed lit up.
  await page.mouse.move(0, 0);

  // Fonts arrive after the first paint, and a screenshot taken before
  // them shows the fallback face.
  await page.evaluate(() => document.fonts.ready);

  // Grow the window to the whole page, so a long page is shown whole with
  // its footer at the foot. A `fullPage` capture would stitch the pinned
  // footer in where the window ended, across the middle of the page.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: WIDTH, height: Math.max(height, MIN_HEIGHT) });
  await page.waitForTimeout(200);

  await page.screenshot({
    path: path.join(OUTPUT, `${name}.png`),
    animations: "disabled",
  });

  await page.setViewportSize({ width: WIDTH, height: MIN_HEIGHT });
}
