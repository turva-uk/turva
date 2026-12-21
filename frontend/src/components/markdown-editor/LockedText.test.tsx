/**
 * LockedText tests: Turva's note over a locked part's text.
 */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import fs from "node:fs";
import path from "node:path";

import { renderWithMantine } from "@/test/test-utils";
import LockedText, { LOCKED_NOTE, PartSource } from "./LockedText";

describe("LockedText", () => {
  it("puts Turva's note over the part, which sits in a box of its own", () => {
    renderWithMantine(
      <LockedText note={LOCKED_NOTE}>
        <PartSource text="Reviewed in **March**." />
      </LockedText>,
    );

    const note = screen.getByTestId("locked-part-note");
    const text = screen.getByTestId("locked-text");

    expect(note).toHaveTextContent(LOCKED_NOTE);
    expect(text).not.toContainElement(note);
    expect(note.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // A person must never see drawn anything they cannot make in the editor.
  it("shows the part's source, line for line, never drawn", () => {
    const source =
      '!!! note "Check the dose"\n    Reviewed in **March**. <div class="x">Signed</div>';

    renderWithMantine(
      <LockedText note={LOCKED_NOTE}>
        <PartSource text={source} />
      </LockedText>,
    );

    const text = screen.getByTestId("locked-text");

    expect(text.querySelector("pre code")?.textContent).toBe(source);
    expect(text.querySelector("strong, aside, div.x")).toBeNull();
  });

  // Inside the writing area, the editor's own code-block style would give
  // the source Mantine's fill, its colour and a smaller size.
  it("keeps the source in the words' own size and colour, with no fill", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "LockedPart.module.css"),
      "utf-8",
    );
    const rule = /\.source \.lines\s*{([^}]*)}/.exec(css)?.[1] ?? "";

    expect(rule).toMatch(/font-size:\s*1em;/);
    expect(rule).toMatch(/color:\s*inherit;/);
    expect(rule).toMatch(/background:\s*none;/);
    expect(rule).toMatch(/white-space:\s*pre-wrap;/);
  });
});
