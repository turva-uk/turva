/**
 * Tests for ClashPart: a part both people changed, decided on its own,
 * drawn as the field clash card is.
 */

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { statusColours } from "@/styles/semanticColours";
import { renderWithMantine } from "@/test/test-utils";
import ClashPart, { type ClashPartProps } from "./ClashPart";
import { SAMPLE_CLASHES, SAMPLE_OKAFOR } from "./sampleConflict";

function draw(props: Partial<ClashPartProps> = {}) {
  const actions = {
    onUseNewer: vi.fn(),
    onUseMine: vi.fn(),
    onEdit: vi.fn(),
  };

  renderWithMantine(
    <ClashPart
      decision="undecided"
      {...SAMPLE_CLASHES.paragraph}
      author={SAMPLE_OKAFOR}
      canEdit
      {...actions}
      {...props}
    />,
  );

  return actions;
}

function values(): string[] {
  return screen.getAllByTestId("quoted-text").map((each) => (each.textContent ?? "").trim());
}

describe("ClashPart", () => {
  it("asks which to keep, with three choices and no buttons", () => {
    draw();

    const group = screen.getByRole("radiogroup", { name: "Choose which to keep" });

    expect(group).toHaveAccessibleDescription(
      /^You changed this part, and Joseph Okafor saved a change to it on .*, after you opened it\.$/,
    );
    expect(screen.getAllByRole("radio").map((each) => each.getAttribute("value"))).toEqual([
      "mine",
      "theirs",
      "edit",
    ]);
    expect(screen.getByRole("radio", { name: "Keep your version" })).not.toBeChecked();
    expect(
      screen.getByRole("radio", { name: "Keep Joseph Okafor's version" }),
    ).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Edit your version" })).not.toBeChecked();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows each version whole, in a box under its choice, with no marks", () => {
    draw();

    expect(values()).toEqual([
      "Three hazards remain open, and each has a named owner.",
      "Two hazards remain open, and one is closed.",
    ]);
    expect(document.querySelector("del, ins")).toBeNull();
  });

  it("has the field clash card's info stripe", () => {
    draw();

    const card = screen.getByTestId("clash-part");

    expect(card).toHaveAttribute("data-stripe", "info");
    expect(card.getAttribute("style")).toContain(
      `--base-card-stripe: ${statusColours.info.fg}`,
    );
  });

  it("decides this part alone with each choice", async () => {
    const user = userEvent.setup();
    const actions = draw();

    await user.click(screen.getByRole("radio", { name: "Keep your version" }));
    await user.click(screen.getByRole("radio", { name: "Keep Joseph Okafor's version" }));
    await user.click(screen.getByRole("radio", { name: "Edit your version" }));
    expect(actions.onUseMine).toHaveBeenCalledOnce();
    expect(actions.onUseNewer).toHaveBeenCalledOnce();
    expect(actions.onEdit).toHaveBeenCalledOnce();
  });

  it("shows what was decided as the chosen option, and changes it by choosing another", async () => {
    const user = userEvent.setup();
    const actions = draw({ decision: "dropped" });

    expect(screen.getByRole("radio", { name: "Keep Joseph Okafor's version" })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Keep your version" }));
    expect(actions.onUseMine).toHaveBeenCalledOnce();
  });

  it("shows the part to edit under the choices only once editing is chosen", () => {
    draw({ decision: "edited", children: "The editor." });

    expect(screen.getByRole("radio", { name: "Edit your version" })).toBeChecked();
    // The chosen option names the part to edit; it has no label of its own.
    expect(screen.getByRole("group", { name: "Edit your version" })).toHaveTextContent(
      "The editor.",
    );
    expect(
      screen.queryByText("Edited text (text causing formatting issues removed)"),
    ).toBeNull();
  });

  it("shows no part to edit before editing is chosen", () => {
    draw({ children: "The editor." });

    expect(screen.queryByText("The editor.")).toBeNull();
  });

  it("offers only the two versions when the person's cannot be opened to edit", () => {
    draw({ ...SAMPLE_CLASHES.locked, canEdit: false });

    expect(screen.queryByRole("radio", { name: "Edit your version" })).toBeNull();
    // A locked part shows as the reader shows it, beside the part changed.
    expect(values()[0]).toContain("Readings are checked by the practice each month.");
    expect(values()[0]).toContain("A practice nurse reads each one the same day.");
    expect(values()[1]).toContain("Readings are checked by the practice each week.");
  });

  it("names a deletion by somebody else, and strikes through the text it deleted", () => {
    draw(SAMPLE_CLASHES.theyDeleted);

    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(
      /^You changed this part, and Joseph Okafor deleted it on /,
    );
    expect(values()).toEqual([
      "See the hazard log, and the clinical risk management plan.",
      "See the hazard log.",
    ]);
    expect(screen.getByTestId("deleted-text").tagName).toBe("DEL");
    expect(screen.getAllByTestId("quoted-text")[1]).toContainElement(
      screen.getByTestId("deleted-text"),
    );
  });

  it("names the person's own deletion", () => {
    draw(SAMPLE_CLASHES.youDeleted);

    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(
      /^You deleted this part, and Joseph Okafor saved a change to it on /,
    );
    expect(values()).toEqual([
      "See the hazard log.",
      "See the hazard log, and the practice's own procedures.",
    ]);
    expect(screen.getAllByTestId("quoted-text")[0]).toContainElement(
      screen.getByTestId("deleted-text"),
    );
  });

  it("strikes through the deleted text in the read-only view too", () => {
    draw({ ...SAMPLE_CLASHES.youDeleted, readOnly: true });

    expect(screen.getByTestId("deleted-text")).toHaveTextContent("See the hazard log.");
    expect(screen.queryByText(/^Deleted$/)).toBeNull();
  });

  it("refuses a deletion without the text it deleted", () => {
    // React reports the error it throws; the test expects it, so keeps it quiet.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => draw({ ...SAMPLE_CLASHES.youDeleted, deleted: null })).toThrow(
      "A deletion in a clash needs the text it deleted.",
    );

    error.mockRestore();
  });

  it("says you, not your own name, when the newer save was yours", () => {
    draw({ author: { ...SAMPLE_OKAFOR, by_you: true } });

    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(
      /^You changed this part here, and you also saved a different change to it elsewhere on .*, after you opened it\.$/,
    );
    expect(screen.getByRole("radio", { name: "Keep this version" })).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: "Keep the version you saved" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Edit this version" })).toBeInTheDocument();
    expect(screen.queryByText(/Joseph Okafor/)).toBeNull();
  });

  it("says plainly when Turva cannot say who changed it", () => {
    draw({ author: null });

    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(
      "You changed this part, and somebody else saved a change to it, after you opened it.",
    );
    expect(screen.getByRole("radio", { name: "Keep the newer version" })).toBeInTheDocument();
  });

  it("shows both versions and offers nothing when read-only", () => {
    draw({ readOnly: true });

    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("You both changed this part")).toBeInTheDocument();
    expect(values()).toHaveLength(2);
  });

  it("keeps Turva's question and choices apart from the text being edited", () => {
    draw({ decision: "edited", children: "The editor." });

    const turva = screen.getByRole("radiogroup").closest("[contenteditable='false']");

    expect(turva).not.toBeNull();
    expect(turva).not.toHaveTextContent("The editor.");
  });
});
