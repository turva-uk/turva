/**
 * Tests for CarriedChangePart: one of the person's own changes, carried
 * over onto a newer version, decided on its own, as a clash is.
 */

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { statusColours } from "@/styles/semanticColours";
import { renderWithMantine } from "@/test/test-utils";
import CarriedChangePart, { type CarriedChangePartProps } from "./CarriedChangePart";

function draw(props: Partial<CarriedChangePartProps> = {}) {
  const actions = {
    onKeep: vi.fn(),
    onDrop: vi.fn(),
    onEdit: vi.fn(),
  };

  renderWithMantine(
    <CarriedChangePart
      decision="undecided"
      texts={["My fictional paragraph."]}
      replaced={["The fictional paragraph I changed."]}
      canEdit
      {...actions}
      {...props}
    />,
  );

  return actions;
}

function versions(): string[] {
  return screen.getAllByTestId("quoted-text").map((each) => (each.textContent ?? "").trim());
}

describe("CarriedChangePart", () => {
  it("asks to check the change still fits, with three choices and no buttons", () => {
    draw();

    expect(
      screen.getByRole("radiogroup", { name: "Choose which to keep" }),
    ).toHaveAccessibleDescription(
      "Somebody saved a newer version of this document after you opened it. Nobody else changed this part, but check your change still fits the document around it.",
    );
    expect(screen.getAllByRole("radio").map((each) => each.getAttribute("value"))).toEqual([
      "mine",
      "theirs",
      "edit",
    ]);
    expect(screen.getByRole("radio", { name: "Keep your change" })).not.toBeChecked();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows each version whole, in a box under its choice", () => {
    draw();

    expect(versions()).toEqual([
      "My fictional paragraph.",
      "The fictional paragraph I changed.",
    ]);
  });

  it("has the clash card's info stripe", () => {
    draw();

    const card = screen.getByTestId("carried-change-part");

    expect(card).toHaveAttribute("data-stripe", "info");
    expect(card.getAttribute("style")).toContain(
      `--base-card-stripe: ${statusColours.info.fg}`,
    );
  });

  it("decides this part alone with each choice", async () => {
    const user = userEvent.setup();
    const actions = draw();

    await user.click(screen.getByRole("radio", { name: "Keep your change" }));
    await user.click(screen.getByRole("radio", { name: "Undo your change" }));
    await user.click(screen.getByRole("radio", { name: "Edit your change" }));
    expect(actions.onKeep).toHaveBeenCalledOnce();
    expect(actions.onDrop).toHaveBeenCalledOnce();
    expect(actions.onEdit).toHaveBeenCalledOnce();
  });

  it("shows what was decided as the chosen option, and changes it by choosing another", async () => {
    const user = userEvent.setup();
    const actions = draw({ decision: "dropped" });

    expect(screen.getByRole("radio", { name: "Undo your change" })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: "Keep your change" }));
    expect(actions.onKeep).toHaveBeenCalledOnce();
  });

  it("offers no editing when the editor cannot show the change formatted", () => {
    draw({ canEdit: false });

    expect(screen.queryByRole("radio", { name: "Edit your change" })).toBeNull();
  });

  it("shows the editor's copy under the choices, named by the chosen option", () => {
    draw({ decision: "edited", children: "The editor." });

    expect(screen.getByRole("group", { name: "Edit your change" })).toHaveTextContent(
      "The editor.",
    );
    expect(
      screen.queryByText("Edited text (text causing formatting issues removed)"),
    ).toBeNull();
    expect(screen.queryByText("Original text")).toBeNull();
  });

  it("asks to check a deletion, with no editing, since nothing is left to edit", () => {
    draw({ texts: [] });

    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(
      /but check your deletion still fits the document around it\.$/,
    );
    expect(screen.getByRole("radio", { name: "Keep your deletion" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Undo your deletion" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /^Edit/ })).toBeNull();
    // Nobody else changed it, so the text deleted is the text it replaces.
    expect(versions()).toEqual([
      "The fictional paragraph I changed.",
      "The fictional paragraph I changed.",
    ]);
    expect(screen.getByTestId("deleted-text").tagName).toBe("DEL");
    expect(screen.queryByText(/^Deleted$/)).toBeNull();
  });

  it("says when the newer version has nothing where the change adds a part", () => {
    draw({ replaced: [] });

    expect(versions()[1]).toBe("Nothing: your change adds this part");
  });

  it("shows both versions and offers nothing when read-only", () => {
    draw({ readOnly: true });

    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("You changed this part")).toBeInTheDocument();
    expect(versions()).toHaveLength(2);
  });
});
