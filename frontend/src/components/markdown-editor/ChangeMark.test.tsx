import fs from "node:fs";
import path from "node:path";

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import { statusColours } from "@/styles/semanticColours";
import ChangeMark from "./ChangeMark";
import { TONE_STRIPES, type ChangeTone } from "./changeTone";

const css = fs.readFileSync(path.join(import.meta.dirname, "ChangeMark.module.css"), "utf-8");

describe("ChangeMark", () => {
  it("names its stretch by its label, so a screen reader hears whose change it is", () => {
    renderWithMantine(
      <ChangeMark tone="theirs" label="Changed by Joseph Okafor">
        Fictional text.
      </ChangeMark>,
    );

    expect(screen.getByRole("group", { name: "Changed by Joseph Okafor" })).toHaveTextContent(
      "Fictional text.",
    );
  });

  it("says whose change it is in the tone, which sets the bar's colour", () => {
    renderWithMantine(<ChangeMark tone="mine" label="Your change, carried over" />);

    expect(screen.getByRole("group")).toHaveAttribute("data-tone", "mine");
  });

  it("puts its label, detail and buttons in the strip, and the document's text beneath it", () => {
    renderWithMantine(
      <ChangeMark
        tone="mine"
        label="Your change, carried over"
        detail={<span>Keep it or drop it.</span>}
        actions={<button type="button">Keep</button>}
      >
        Fictional text.
      </ChangeMark>,
    );

    const strip = document.querySelector("[data-change-strip]");

    expect(strip).toHaveAttribute("contenteditable", "false");
    expect(strip).toHaveTextContent("Your change, carried over");
    expect(strip).toHaveTextContent("Keep it or drop it.");
    expect(strip).toContainElement(screen.getByRole("button", { name: "Keep" }));
    expect(strip).not.toHaveTextContent("Fictional text.");
    expect(screen.getByRole("group")).toHaveTextContent("Fictional text.");
  });

  it("shows whose change it is by its tone, with no icon", () => {
    renderWithMantine(<ChangeMark tone="theirs" label="Changed by Joseph Okafor" />);

    expect(screen.getByRole("group")).toHaveAttribute("data-tone", "theirs");
    expect(screen.getByRole("group").querySelector("svg")).toBeNull();
  });
});

// Every status fill is below the 3:1 a line needs on the dark card, so the
// stripe takes each colour's `fg`, through `BaseCard`'s `stripe`.
describe("ChangeMark stripe colours", () => {
  const tones: readonly ChangeTone[] = ["mine", "theirs", "decided"];

  it.each(tones)("draws the stripe for a %s change in its status colour's fg", (tone) => {
    const colour = TONE_STRIPES[tone];
    renderWithMantine(<ChangeMark tone={tone} label="A change" />);

    const card = screen.getByRole("group");

    expect(card).toHaveAttribute("data-stripe", colour);
    expect(card.getAttribute("style")).toContain(
      `--base-card-stripe: ${statusColours[colour].fg}`,
    );
  });

  it("is one card, as FieldClash is, with the document's text in a grey box", () => {
    renderWithMantine(
      <ChangeMark tone="mine" label="Your change, carried over">
        Fictional text.
      </ChangeMark>,
    );

    expect(screen.getByRole("group")).toHaveClass("mantine-Card-root");
    expect(css).toMatch(/\.body\s*{[^}]*background-color:\s*var\(--mantine-color-gray-1\);/);
    expect(css).toMatch(/\.body\s*{[^}]*border-radius:\s*var\(--mantine-radius-md\);/);
    // Indented as the decision cards' version boxes are, so they line up.
    expect(css).toMatch(
      /\.body\s*{[^}]*margin-inline:\s*calc\(\s*var\(--mantine-spacing-sm\) \+ var\(--radio-size-md, 1\.25rem\) \+ var\(--mantine-spacing-sm\)\s*\)\s*var\(--mantine-spacing-sm\);/,
    );
    expect(css).not.toMatch(/border-left/);
  });
});
