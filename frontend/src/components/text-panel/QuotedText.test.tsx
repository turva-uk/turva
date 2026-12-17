/**
 * QuotedText tests: the grey box round the document's own words.
 */

import fs from "node:fs";
import path from "node:path";

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BodyText } from "@/components/typography";
import { renderWithMantine } from "@/test/test-utils";
import QuotedText from "./QuotedText";

const css = fs.readFileSync(path.join(import.meta.dirname, "QuotedText.module.css"), "utf-8");

describe("QuotedText", () => {
  it("holds the words it is given, and nothing of its own", () => {
    renderWithMantine(
      <QuotedText>
        <BodyText>Readings are reviewed in a daily batch.</BodyText>
      </QuotedText>,
    );

    expect(screen.getByTestId("quoted-text")).toHaveTextContent(
      /^Readings are reviewed in a daily batch\.$/,
    );
  });

  it("is a grey box with a border and the md radius, darker grey in dark mode", () => {
    expect(css).toMatch(/\.quoted\s*{[^}]*background-color:\s*var\(--mantine-color-gray-1\);/);
    expect(css).toMatch(/\.quoted\s*{[^}]*border-radius:\s*var\(--mantine-radius-md\);/);
    expect(css).toMatch(/\.quoted\s*{[^}]*border:\s*0\.0625rem solid/);
    expect(css).toMatch(
      /\[data-mantine-color-scheme="dark"\] \.quoted\s*{[^}]*background-color:\s*var\(--mantine-color-gray-8\);/,
    );
  });

  it("breaks a long word inside the box", () => {
    expect(css).toMatch(/\.quoted\s*{[^}]*overflow-wrap:\s*anywhere;/);
  });
});
