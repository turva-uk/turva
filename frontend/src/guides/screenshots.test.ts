/**
 * Checks the guides' screenshots against their text and their recorded
 * highlights, so a guide never shows a missing picture, a picture with no
 * highlight, or a highlight that asks nothing the reader can do.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isHighlightAction, isHighlightBox } from "@/components/highlight";
import { guideBlocks, guideBody, type ScreenshotBlock } from "./content";
import { GUIDE_HIGHLIGHTED_IMAGES, guideHighlights, readHighlights } from "./highlights";
import RECORDED from "./highlights.json";
import { GUIDES } from "./registry";

/** The folder the guides' pictures are served from. */
const PUBLIC = path.resolve(import.meta.dirname, "../../public");

/** Every screenshot every guide shows, in order. */
const SCREENSHOTS: readonly ScreenshotBlock[] = GUIDES.flatMap(({ slug }) => {
  const body = guideBody(slug);

  if (body === undefined) {
    throw new Error(`The guide ${slug} has no text.`);
  }

  return guideBlocks(body).filter((block) => block.kind === "screenshot");
});

/** Every picture under `public/guides/`, as "guides/<slug>/<name>.png". */
function picturesOnDisk(): string[] {
  const root = path.join(PUBLIC, "guides");

  if (!fs.existsSync(root)) {
    return [];
  }

  return fs
    .readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".png"))
    .map((file) => `guides/${file.split(path.sep).join("/")}`)
    .sort();
}

describe("the guides' screenshots", () => {
  it("shows at least one, so these checks check something", () => {
    expect(SCREENSHOTS.length).toBeGreaterThan(0);
  });

  it("shows only pictures that are in public/guides/", () => {
    const missing = SCREENSHOTS.map(({ image }) => image).filter(
      (image) => !fs.existsSync(path.join(PUBLIC, image)),
    );

    expect(missing).toEqual([]);
  });

  it("keeps no picture that no guide shows", () => {
    const shown = new Set(SCREENSHOTS.map(({ image }) => image));

    expect(picturesOnDisk().filter((image) => !shown.has(image))).toEqual([]);
  });

  it("gives every picture alt text", () => {
    expect(SCREENSHOTS.filter(({ alt }) => alt.trim() === "")).toEqual([]);
  });

  it("has a recorded highlight on every picture", () => {
    expect(SCREENSHOTS.filter(({ image }) => guideHighlights(image).length === 0)).toEqual([]);
  });

  it("records highlights only for pictures a guide shows", () => {
    const shown = new Set(SCREENSHOTS.map(({ image }) => image));

    expect(Object.keys(RECORDED).filter((image) => !shown.has(image))).toEqual([]);
  });

  it("records every highlight as a box with one of the four actions", () => {
    const malformed = Object.entries(RECORDED).flatMap(([image, boxes]) =>
      (boxes as unknown[])
        .filter(
          (box) =>
            !isHighlightBox(box) || !isHighlightAction((box as { action?: unknown }).action),
        )
        .map(() => image),
    );

    expect(malformed).toEqual([]);
    expect(GUIDE_HIGHLIGHTED_IMAGES).toHaveLength(Object.keys(RECORDED).length);
  });
});

describe("readHighlights", () => {
  const box = { x: 0.1, y: 0.2, width: 0.3, height: 0.04 };

  it("reads each picture's boxes with their actions", () => {
    const read = readHighlights({ "guides/a/01.png": [{ ...box, action: "press" }] });

    expect(read.get("guides/a/01.png")).toEqual([{ box, action: "press" }]);
  });

  it("drops a picture whose highlight has no action", () => {
    expect(readHighlights({ "guides/a/01.png": [box] }).size).toBe(0);
  });

  it("drops a picture whose highlight asks for an action that is not one of the four", () => {
    expect(readHighlights({ "guides/a/01.png": [{ ...box, action: "drag" }] }).size).toBe(0);
  });

  it("drops a picture whose box is outside the picture", () => {
    expect(
      readHighlights({ "guides/a/01.png": [{ ...box, x: 1.2, action: "read" }] }).size,
    ).toBe(0);
  });

  it("reads nothing from something that is not a record", () => {
    expect(readHighlights(null).size).toBe(0);
    expect(readHighlights([]).size).toBe(0);
  });
});
