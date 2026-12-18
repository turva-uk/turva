/**
 * LockedText tests: Turva's note over a locked part's text.
 */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MarkdownView } from "@/components/typography";
import { renderWithMantine } from "@/test/test-utils";
import LockedText, { LOCKED_NOTE } from "./LockedText";

describe("LockedText", () => {
  it("puts Turva's note over the part, which sits in a box of its own", () => {
    renderWithMantine(
      <LockedText note={LOCKED_NOTE}>
        <MarkdownView source="Reviewed in **March**." />
      </LockedText>,
    );

    const note = screen.getByTestId("locked-part-note");
    const text = screen.getByTestId("locked-text");

    expect(note).toHaveTextContent(LOCKED_NOTE);
    expect(text).not.toContainElement(note);
    expect(note.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("draws inside the box whatever part it is given", () => {
    renderWithMantine(
      <LockedText note={LOCKED_NOTE}>
        <MarkdownView source={'Reviewed in **March**. <div class="x">Signed</div>'} />
      </LockedText>,
    );

    expect(screen.getByText("March").tagName).toBe("STRONG");
    expect(screen.getByTestId("locked-text")).toHaveTextContent('<div class="x">');
  });
});
