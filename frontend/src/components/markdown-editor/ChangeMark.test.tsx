import fs from "node:fs";
import path from "node:path";

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import ChangeMark from "./ChangeMark";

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

  it("gives a clash a tone of its own, shown by its bar, with no icon", () => {
    renderWithMantine(<ChangeMark tone="clash" label="You both changed this" />);

    expect(screen.getByRole("group")).toHaveAttribute("data-tone", "clash");
    expect(screen.getByRole("group").querySelector("svg")).toBeNull();
  });
});

// The fills, `--<name>-color`, are below the 3:1 a line needs on the dark
// card, so every line here takes a status word colour, `--<name>-text-color`.
describe("ChangeMark.module.css line colours", () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, "ChangeMark.module.css"), "utf-8");

  it("draws the bar for each kind of change in a status word colour", () => {
    expect(css).toMatch(/\.mark\s*{[^}]*--change-mark-colour:\s*var\(--info-text-color\);/);
    expect(css).toMatch(
      /\[data-tone="mine"\]\s*{[^}]*--change-mark-colour:\s*var\(--accent-text-color\);/,
    );
    expect(css).toMatch(
      /\[data-tone="clash"\]\s*{[^}]*--change-mark-colour:\s*var\(--warning-text-color\);/,
    );
    expect(css).toMatch(
      /\[data-tone="decided"\]\s*{[^}]*--change-mark-colour:\s*var\(--success-text-color\);/,
    );
    expect(css).not.toMatch(/var\(--(success|warning|outstanding|info|accent|alert)-color\)/);
  });
});
