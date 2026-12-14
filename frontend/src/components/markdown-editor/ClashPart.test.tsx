import fs from "node:fs";
import path from "node:path";

/**
 * Tests for ClashPart: a part both people changed, decided on its own.
 */

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import ClashPart, { type ClashPartProps } from "./ClashPart";
import { SAMPLE_CLASHES, SAMPLE_OKAFOR } from "./sampleConflict";

function draw(props: Partial<ClashPartProps> = {}) {
  const actions = {
    onUseNewer: vi.fn(),
    onUseMine: vi.fn(),
    onEdit: vi.fn(),
    onChangeDecision: vi.fn(),
  };

  renderWithMantine(
    <ClashPart
      decision="undecided"
      {...SAMPLE_CLASHES.paragraph}
      author={SAMPLE_OKAFOR}
      {...actions}
      {...props}
    />,
  );

  return actions;
}

describe("ClashPart", () => {
  it("opens on the changes, with no bulk action", () => {
    draw();

    expect(screen.getByText("You both changed this: decide before saving")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Changes" })).toBeChecked();
    expect(screen.getByRole("radiogroup", { name: "Show" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /all/i })).not.toBeInTheDocument();
  });

  it("says each changed word's version in words, not only by its line", () => {
    draw();

    const deleted = document.querySelectorAll("del");
    const added = document.querySelectorAll("ins");

    expect(deleted[0]).toHaveTextContent(/^Only in the newer version: /);
    expect(added[0]).toHaveTextContent(/^Only in your version: /);
    expect(
      screen.getByText(
        "Struck through: only in the newer version. Underlined: only in your version.",
      ),
    ).toBeInTheDocument();
  });

  it("marks a table inside its changed cells", () => {
    draw(SAMPLE_CLASHES.table);

    const owner = screen.getAllByRole("cell")[1];

    if (!owner) throw new Error("No owner cell");
    expect(
      within(owner)
        .getByText(/Dr Anita Patel/)
        .closest("del"),
    ).not.toBeNull();
    expect(
      within(owner)
        .getByText(/Joseph Okafor/)
        .closest("ins"),
    ).not.toBeNull();
    expect(screen.getAllByRole("cell")[0]?.querySelector("del, ins")).toBeNull();
  });

  it("shows a locked part whole in each version", () => {
    draw(SAMPLE_CLASHES.locked);

    expect(screen.queryByText(/^Struck through/)).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Newer version" })).toHaveTextContent(
      "Readings are checked by the practice each week.",
    );
    expect(screen.getByRole("group", { name: "Your version" })).toHaveTextContent(
      "Readings are checked by the practice each day.",
    );
  });

  it("shows each version whole, one at a time", async () => {
    const user = userEvent.setup();

    draw();
    await user.click(screen.getByRole("radio", { name: "Newer version" }));
    expect(screen.getByText("Two hazards remain open, and one is closed.")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "Your version" }));
    expect(
      screen.getByText("Three hazards remain open, and each has a named owner."),
    ).toBeInTheDocument();
  });

  it("offers Use newer, Use mine and Edit, each for this part alone", async () => {
    const user = userEvent.setup();
    const actions = draw();

    await user.click(screen.getByRole("button", { name: "Use newer" }));
    await user.click(screen.getByRole("button", { name: "Use mine" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(actions.onUseNewer).toHaveBeenCalledOnce();
    expect(actions.onUseMine).toHaveBeenCalledOnce();
    expect(actions.onEdit).toHaveBeenCalledOnce();
  });

  it("says what was decided, with Change decision", async () => {
    const user = userEvent.setup();
    const actions = draw({ decision: "dropped" });

    expect(screen.getByText("The newer version is used.")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change decision" }));
    expect(actions.onChangeDecision).toHaveBeenCalledOnce();
  });

  it("names a deletion, and who made it", () => {
    draw(SAMPLE_CLASHES.theyDeleted);

    expect(screen.getByText(/^Deleted by Joseph Okafor,/)).toBeInTheDocument();
  });

  it("says you, not your own name, when the newer save was yours", () => {
    draw({ author: { ...SAMPLE_OKAFOR, by_you: true } });

    expect(
      screen.getByText("You changed this in two places: decide before saving"),
    ).toBeInTheDocument();
    expect(document.querySelector("[data-change-strip]")).toHaveTextContent(
      /Changed by you elsewhere, .*, while you changed it here\./,
    );
    expect(screen.queryByText(/Joseph Okafor/)).toBeNull();
  });

  it("says plainly when Turva cannot say who changed it", () => {
    draw({ author: null });

    expect(
      screen.getByText("Changed by somebody else since you opened it."),
    ).toBeInTheDocument();
  });

  it("offers nothing when read-only", () => {
    draw({ readOnly: true });

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps Turva's words, the switch and the buttons in the strip, apart from the document's text", () => {
    draw();

    const strip = document.querySelector("[data-change-strip]");
    const group = screen.getByRole("group", { name: /You both changed this/ });

    expect(group).toHaveAttribute("data-tone", "clash");
    expect(strip).toHaveTextContent(/Changed by .*, while you changed it too\./);
    expect(strip).toHaveTextContent(
      "Struck through: only in the newer version. Underlined: only in your version.",
    );
    expect(strip).toContainElement(screen.getByRole("radiogroup", { name: "Show" }));
    expect(strip).toContainElement(screen.getByRole("button", { name: "Use mine" }));
    expect(strip?.querySelector("del, ins")).toBeNull();
  });
});

// The fills, `--<name>-color`, are below the 3:1 a line needs on the dark
// card, so every line here takes a status word colour, `--<name>-text-color`.
describe("ClashPart.module.css line colours", () => {
  const css = fs.readFileSync(path.join(import.meta.dirname, "ClashPart.module.css"), "utf-8");

  it("draws the strike through deleted words and the line under inserted words in status word colours", () => {
    expect(css).toMatch(
      /\.changes del\s*{[^}]*text-decoration-color:\s*var\(--alert-text-color\);/,
    );
    expect(css).toMatch(
      /\.changes ins\s*{[^}]*text-decoration-color:\s*var\(--success-text-color\);/,
    );
    expect(css).not.toMatch(/var\(--(success|warning|outstanding|info|accent|alert)-color\)/);
  });
});
