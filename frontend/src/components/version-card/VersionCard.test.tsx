/**
 * VersionCard tests: the one card every change since a record was opened
 * is shown on.
 */

import fs from "node:fs";
import path from "node:path";

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { statusColours } from "@/styles/semanticColours";
import { renderWithMantine } from "@/test/test-utils";
import VersionCard from "./VersionCard";

const css = fs.readFileSync(path.join(import.meta.dirname, "VersionCard.module.css"), "utf-8");

describe("VersionCard", () => {
  it("is a card named by its title, so a screen reader hears whose change it is", () => {
    renderWithMantine(
      <VersionCard title="Changed by Joseph Okafor">Fictional text.</VersionCard>,
    );

    const card = screen.getByRole("group", { name: "Changed by Joseph Okafor" });

    expect(card).toHaveClass("mantine-Card-root");
    expect(card).toHaveTextContent("Fictional text.");
    expect(screen.getByText("Changed by Joseph Okafor").tagName).toBe("P");
  });

  // Every status fill is below the 3:1 a line needs on the dark card.
  it("has the info stripe down its left edge, in the colour's fg", () => {
    renderWithMantine(
      <VersionCard title="Changed by Joseph Okafor" data-testid="card">
        Fictional text.
      </VersionCard>,
    );

    const card = screen.getByTestId("card");

    expect(card).toHaveAttribute("data-stripe", "info");
    expect(card.getAttribute("style")).toContain(
      `--base-card-stripe: ${statusColours.info.fg}`,
    );
  });

  it("is no named group without a title, as when its choice asks the question", () => {
    renderWithMantine(<VersionCard data-testid="card">A choice.</VersionCard>);

    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.getByTestId("card")).toHaveTextContent("A choice.");
  });

  it("keeps its title out of the document's text inside the editor", () => {
    renderWithMantine(
      <VersionCard title="Changed by Joseph Okafor" inDocument>
        Fictional text.
      </VersionCard>,
    );

    const words = document.querySelector("[data-version-card-words]");

    expect(words).toHaveAttribute("contenteditable", "false");
    expect(words).toHaveTextContent(/^Changed by Joseph Okafor$/);
    expect(words).not.toHaveTextContent("Fictional text.");
    expect(css).toMatch(/\.card\[data-in-document\] \.words\s*{[^}]*user-select:\s*none;/);
  });

  it("leaves its title alone outside the editor", () => {
    renderWithMantine(
      <VersionCard title="Changed by Joseph Okafor">Fictional text.</VersionCard>,
    );

    expect(document.querySelector("[data-version-card-words]")).not.toHaveAttribute(
      "contenteditable",
    );
  });

  it("lines its contents up with the boxes under a choice's options when asked", () => {
    renderWithMantine(
      <VersionCard title="Changed by Joseph Okafor" alignWithChoices>
        Fictional text.
      </VersionCard>,
    );

    expect(screen.getByText("Fictional text.")).toHaveAttribute("data-aligned", "true");
    expect(css).toMatch(
      /\.contents\[data-aligned\]\s*{[^}]*margin-inline:\s*calc\(\s*var\(--mantine-spacing-sm\) \+ var\(--radio-size-md, 1\.25rem\) \+ var\(--mantine-spacing-sm\)\s*\)\s*var\(--mantine-spacing-sm\);/,
    );
  });
});
