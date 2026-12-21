/**
 * PartVersion tests: one version of a part, whole, in a quoted box.
 */

import fs from "node:fs";
import path from "node:path";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import { EditorMarksContext } from "./editorMarks";
import PartVersion from "./PartVersion";

describe("PartVersion", () => {
  it("draws each of the version's parts as a reader shows them, in one box", () => {
    renderWithMantine(<PartVersion texts={["First part.", "**Second** part."]} />);

    const box = screen.getByTestId("quoted-text");

    expect(box).toHaveTextContent(/First part\.\s*Second part\./);
    expect(screen.getByText("Second").tagName).toBe("STRONG");
  });

  it("draws underline and strikethrough only inside an editor whose site shows them", () => {
    const text = "^^Checked^^ and ~~withdrawn~~.";
    const { unmount } = renderWithMantine(
      <EditorMarksContext.Provider value>
        <PartVersion texts={[text]} />
      </EditorMarksContext.Provider>,
    );

    expect(screen.getByText("Checked").tagName).toBe("U");
    expect(screen.getByText("withdrawn").tagName).toBe("S");
    unmount();

    // Locked, and drawn as that site shows it: carets and tildes as typed.
    renderWithMantine(<PartVersion texts={[text]} />);
    expect(screen.getByTestId("locked-part-note")).toBeInTheDocument();
    expect(screen.getByTestId("locked-text")).toHaveTextContent(text);
    expect(screen.getByTestId("locked-text").querySelector("u, s, del, ins")).toBeNull();
  });

  it("shows a deletion's text struck through, never only the word Deleted", () => {
    renderWithMantine(
      <PartVersion deleted texts={["See the hazard log.", "Ask the officer."]} />,
    );

    // Each part is struck on its own, so a locked part's note never is.
    const struck = screen.getAllByTestId("deleted-text");

    expect(struck.map((each) => each.tagName)).toEqual(["DEL", "DEL"]);
    expect(struck[0]).toHaveTextContent("See the hazard log.");
    expect(struck[1]).toHaveTextContent("Ask the officer.");
    for (const each of struck) expect(screen.getByTestId("quoted-text")).toContainElement(each);
  });

  it("strikes the deleted text through in the words' own colour", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "PartVersion.module.css"),
      "utf-8",
    );

    expect(css).toMatch(/\.deleted\s*{[^}]*text-decoration-line:\s*line-through;/);
    expect(css).toMatch(/\.deleted\s*{[^}]*text-decoration-color:\s*currentcolor;/);
  });

  it("draws a table as the editor does, and a callout as a locked part's source", () => {
    renderWithMantine(
      <PartVersion
        texts={[
          '!!! note "Check the dose"\n    Before every clinic.',
          "| Role | Name |\n| --- | --- |\n| Officer | Dr A. Example |",
        ]}
      />,
    );

    const box = screen.getByTestId("quoted-text");

    // Nobody can make a callout in the editor, so its part is a locked one,
    // shown as it is in the file, never drawn as the site draws it.
    expect(screen.getAllByTestId("locked-part-note")).toHaveLength(1);
    expect(screen.getByTestId("part-source").querySelector("code")?.textContent).toBe(
      '!!! note "Check the dose"\n    Before every clinic.',
    );
    expect(box.querySelector("[data-callout]")).toBeNull();
    expect(box.querySelector("table")).toHaveTextContent("Dr A. Example");
    expect(box).not.toHaveTextContent("---");
  });

  // A card sits beside the person's draft: nothing in it is typed into,
  // focused or followed away from the page.
  it("draws plain elements, with nothing to type into, focus or follow", () => {
    renderWithMantine(
      <PartVersion texts={["See the [hazard log](https://example.test/log) **now**."]} />,
    );

    const box = screen.getByTestId("quoted-text");

    expect(box.querySelector("[contenteditable]")).toBeNull();
    expect(box.querySelector("[tabindex]")).toBeNull();
    expect(box.querySelector("a[href]")).toBeNull();
    expect(screen.getByText("hazard log").tagName).toBe("A");
    expect(screen.getByText("now").tagName).toBe("STRONG");
  });

  it("shows a part the editor would lock as the document's locked part does", () => {
    renderWithMantine(
      <PartVersion
        texts={['<div class="sign-off">Signed for the fictional deployment.</div>']}
      />,
    );

    expect(screen.getByTestId("locked-part-note")).toHaveTextContent(
      "Turva cannot edit the formatting of the text below safely.",
    );
    expect(screen.getByTestId("locked-text")).toHaveTextContent('<div class="sign-off">');
    expect(screen.queryByTestId("drawn-part")).toBeNull();
  });

  it("strikes through a deleted locked part's text, never Turva's note over it", () => {
    renderWithMantine(
      <PartVersion
        deleted
        texts={['<div class="sign-off">Signed for the deployment.</div>']}
      />,
    );

    const note = screen.getByTestId("locked-part-note");
    const struck = screen.getByTestId("deleted-text");

    expect(note.closest("del")).toBeNull();
    expect(struck).toHaveTextContent('<div class="sign-off">');
    expect(screen.getByTestId("locked-text")).toContainElement(struck);
  });

  it("rules a table into cells, as the editor does", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "PartVersion.module.css"),
      "utf-8",
    );

    expect(css).toMatch(/\.drawn td\s*{[^}]*border:\s*0\.0625rem solid/);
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
