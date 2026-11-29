import fs from "node:fs";
import path from "node:path";

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";

import BrandSpinner, { BELT_SPINNER_SRC, BELT_SPINNER_STILL_SRC } from "./BrandSpinner";

/** How long each frame of an animated WebP lasts, in milliseconds. */
function frameDurations(file: Buffer): number[] {
  const durations: number[] = [];
  // After the 12-byte header come chunks: a name, a size, then the data,
  // padded to an even length. An ANMF chunk is a frame, with its duration
  // 12 bytes into its data.
  for (let at = 12; at + 8 <= file.length;) {
    const size = file.readUInt32LE(at + 4);
    if (file.toString("latin1", at, at + 4) === "ANMF") {
      durations.push(file.readUIntLE(at + 8 + 12, 3));
    }
    at += 8 + size + (size % 2);
  }

  return durations;
}

describe("BrandSpinner", () => {
  it("never holds the belt still", () => {
    const file = fs.readFileSync(path.join(process.cwd(), "public", "belt-spinner.webp"));
    const durations = frameDurations(file);

    expect(durations.length).toBeGreaterThan(1);
    expect(Math.max(...durations)).toBeLessThanOrEqual(40);
    // Browsers stretch a frame of 10ms or less to 100ms, which would be a pause.
    expect(Math.min(...durations)).toBeGreaterThan(10);
  });

  it("tells screen readers it is loading", () => {
    renderWithMantine(<BrandSpinner />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading");
  });

  it("can say what is loading", () => {
    renderWithMantine(<BrandSpinner label="Loading hazards" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading hazards");
  });

  it("shows Turva's belt animation", () => {
    const { container } = renderWithMantine(<BrandSpinner />);

    expect(container.querySelector("img")?.getAttribute("src")).toBe(BELT_SPINNER_SRC);
    expect(BELT_SPINNER_SRC).toMatch(/belt-spinner\.webp$/);
  });

  it("shows the still frame to somebody who asked for less motion", () => {
    const { container } = renderWithMantine(<BrandSpinner />);
    const source = container.querySelector("picture source");

    expect(source?.getAttribute("media")).toBe("(prefers-reduced-motion: reduce)");
    expect(source?.getAttribute("srcset")).toBe(BELT_SPINNER_STILL_SRC);
  });

  it("hides the image from assistive technology", () => {
    const { container } = renderWithMantine(<BrandSpinner />);

    expect(container.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(container.querySelector("img")?.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("is 4rem square unless told otherwise", () => {
    renderWithMantine(<BrandSpinner />);
    const spinner = screen.getByRole("status").parentElement;

    expect(spinner?.style.width).toContain("4rem");
    expect(spinner?.style.height).toContain("4rem");
  });

  it("takes a size", () => {
    renderWithMantine(<BrandSpinner size="2rem" />);
    const spinner = screen.getByRole("status").parentElement;

    expect(spinner?.style.width).toContain("2rem");
  });
});

const stylesheet = fs.readFileSync(
  path.join(import.meta.dirname, "BrandSpinner.module.css"),
  "utf8",
);

describe("BrandSpinner stylesheet", () => {
  it("keeps the still frame fading in and out for somebody who asked for less motion", () => {
    const reducedMotion = stylesheet.split("@media (prefers-reduced-motion: reduce)")[1] ?? "";

    expect(reducedMotion).toMatch(/\.still\s*\{[^}]*animation: pulse/);
  });
});
