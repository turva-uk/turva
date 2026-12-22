/**
 * Takes one screenshot for a Storybook user story, or for an in-app guide.
 *
 * `name` is the image's place beneath its folder, without its `.png`:
 * `someone-signs-in/01-the-sign-in-page` beneath `public/user-stories/`.
 * The story's steps, or the guide's text, name the same path.
 *
 * Given a `highlight`, it also records where each element sits in the
 * picture, as fractions of the picture's width and height, in the
 * folder's highlights file. A highlight can say what it asks the reader
 * to do, such as `{ on: button, action: "press" }`, and a guide's always
 * does. The step or guide draws its highlight there, so a retake keeps it
 * on the element.
 */

import fs from "fs";
import path from "path";
import type { Locator, Page } from "@playwright/test";
import type { HighlightAction } from "../../src/components/highlight/actions";

/** Where a run's pictures go, and where it records their highlights. */
export type ShotFolder = {
  /** The pictures' folder, and the start of each picture's recorded name */
  pictures: "user-stories" | "guides";
  /** Where each highlighted element sits, by the picture it is in */
  highlights: string;
};

/** The user stories' pictures, which Storybook shows. */
export const USER_STORIES: ShotFolder = {
  pictures: "user-stories",
  highlights: "src/stories/user-stories/highlights.json",
};

/** The in-app guides' pictures. Each of their highlights has an action. */
export const GUIDES: ShotFolder = {
  pictures: "guides",
  highlights: "src/guides/highlights.json",
};

/** A box as fractions of the picture's width and height, from its top left. */
type Box = { x: number; y: number; width: number; height: number };

/** A box with what it asks the reader to do, when that was given. */
type Recorded = Box & { action?: HighlightAction };

/** An element to point at, with what it asks the reader to do. */
export type ActionHighlight = { on: Locator; action: HighlightAction };

type Highlight = Locator | ActionHighlight;

type ShotOptions = {
  /** The element, or elements in order, to point at, such as the button to press */
  highlight?: Highlight | readonly Highlight[];
  /** Where the picture goes: the user stories' folder unless given */
  folder?: ShotFolder;
};

/** Whether *highlight* carries an action. */
function hasAction(highlight: Highlight): highlight is ActionHighlight {
  return "action" in highlight;
}

/** The width every screenshot is taken at, as the config sets. */
const WIDTH = 1280;

/** The shortest window a screenshot is taken in, so a short page is not cut. */
const MIN_HEIGHT = 800;

/** A fraction, to four places: enough for a pixel on a 2560 pixel picture. */
function fraction(value: number, whole: number): number {
  return Math.round((value / whole) * 10_000) / 10_000;
}

/** Where *highlight* sits in a window *height* pixels high, with its action. */
async function boxOf(highlight: Highlight, height: number): Promise<Recorded> {
  const element = hasAction(highlight) ? highlight.on : highlight;
  const box = await element.boundingBox();

  if (box === null) {
    throw new Error("The element to highlight is not on the page.");
  }

  const recorded: Recorded = {
    x: fraction(box.x, WIDTH),
    y: fraction(box.y, height),
    width: fraction(box.width, WIDTH),
    height: fraction(box.height, height),
  };

  return hasAction(highlight) ? { ...recorded, action: highlight.action } : recorded;
}

/**
 * Records *boxes* for *image* in *file*, or takes its old ones away when
 * there are none.
 */
function record(file: string, image: string, boxes: readonly Recorded[]): void {
  const highlights: Record<string, readonly Recorded[]> = fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, readonly Recorded[]>)
    : {};

  if (boxes.length === 0) {
    delete highlights[image];
  } else {
    highlights[image] = boxes;
  }

  const sorted = Object.fromEntries(
    Object.entries(highlights).sort(([a], [b]) => a.localeCompare(b, "en-GB")),
  );

  fs.writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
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

  const folder = options.folder ?? USER_STORIES;
  const highlights: readonly Highlight[] =
    options.highlight === undefined ? [] : [options.highlight].flat();
  const boxes: Recorded[] = [];

  if (folder === GUIDES && !highlights.every(hasAction)) {
    throw new Error(`Every highlight in a guide says what it asks: ${name}`);
  }

  for (const highlight of highlights) {
    boxes.push(await boxOf(highlight, height));
  }

  await page.screenshot({
    path: path.join("public", folder.pictures, `${name}.png`),
    animations: "disabled",
  });
  record(folder.highlights, `${folder.pictures}/${name}.png`, boxes);

  await page.setViewportSize({ width: WIDTH, height: MIN_HEIGHT });
}
