/**
 * PartVersion tests: one version of a part, whole, in a quoted box.
 */

import fs from "node:fs";
import path from "node:path";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import PartVersion from "./PartVersion";

describe("PartVersion", () => {
  it("draws each of the version's parts as a reader shows them, in one box", () => {
    renderWithMantine(<PartVersion texts={["First part.", "**Second** part."]} />);

    const box = screen.getByTestId("quoted-text");

    expect(box).toHaveTextContent(/First part\.\s*Second part\./);
    expect(screen.getByText("Second").tagName).toBe("STRONG");
  });

  it("shows a deletion's text struck through, never only the word Deleted", () => {
    renderWithMantine(
      <PartVersion deleted texts={["See the hazard log.", "Ask the officer."]} />,
    );

    const struck = screen.getByTestId("deleted-text");

    expect(struck.tagName).toBe("DEL");
    expect(struck).toHaveTextContent(/See the hazard log\.\s*Ask the officer\./);
    expect(screen.getByTestId("quoted-text")).toContainElement(struck);
  });

  it("strikes the deleted text through in the words' own colour", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "PartVersion.module.css"),
      "utf-8",
    );

    expect(css).toMatch(/\.deleted\s*{[^}]*text-decoration-line:\s*line-through;/);
    expect(css).toMatch(/\.deleted\s*{[^}]*text-decoration-color:\s*currentcolor;/);
  });

  it("refuses an empty box that does not say why", () => {
    // React reports the error it throws; the test expects it, so keeps it quiet.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => renderWithMantine(<PartVersion texts={[]} />)).toThrow(
      "A version with no part here needs saying why.",
    );

    error.mockRestore();
  });

  it("says what it is given when the version has no part here", () => {
    renderWithMantine(<PartVersion texts={[]} empty="Nothing: your change adds this part" />);

    expect(screen.getByTestId("quoted-text")).toHaveTextContent(
      "Nothing: your change adds this part",
    );
  });
});
