/**
 * Tests for PartChoice: the card every decision in a document is drawn
 * on, as a form's field clash is.
 */

import fs from "node:fs";
import path from "node:path";

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { statusColours } from "@/styles/semanticColours";
import { renderWithMantine } from "@/test/test-utils";
import PartChoice, { type PartChoiceProps, PartVersion } from "./PartChoice";

const css = fs.readFileSync(path.join(import.meta.dirname, "PartChoice.module.css"), "utf-8");

function draw(props: Partial<PartChoiceProps> = {}) {
  const onChoose = vi.fn();

  renderWithMantine(
    <PartChoice
      description="You changed this part."
      options={[
        { value: "mine", label: "Keep yours", detail: <PartVersion texts={["Mine."]} /> },
        { value: "theirs", label: "Keep theirs", detail: <PartVersion texts={[]} /> },
        { value: "edit", label: "Edit yours" },
      ]}
      choice={null}
      onChoose={onChoose}
      data-testid="choice"
      {...props}
    >
      The editor.
    </PartChoice>,
  );

  return onChoose;
}

describe("PartChoice", () => {
  it("asks which to keep, with the info stripe in its fg", () => {
    draw();

    const card = screen.getByTestId("choice");

    expect(
      screen.getByRole("radiogroup", { name: "Choose which to keep" }),
    ).toHaveAccessibleDescription("You changed this part.");
    expect(card).toHaveAttribute("data-stripe", "info");
    expect(card.getAttribute("style")).toContain(
      `--base-card-stripe: ${statusColours.info.fg}`,
    );
  });

  it("draws each version in a box, saying so when it has nothing", () => {
    draw();

    expect(
      screen.getAllByTestId("part-version").map((each) => (each.textContent ?? "").trim()),
    ).toEqual(["Mine.", "Deleted"]);
  });

  it("calls onChoose for a new choice, never for the one already made", async () => {
    const user = userEvent.setup();
    const onChoose = draw({ choice: "mine" });

    await user.click(screen.getByRole("radio", { name: "Keep yours" }));
    expect(onChoose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: "Keep theirs" }));
    expect(onChoose).toHaveBeenCalledWith("theirs");
  });

  it("shows the editor's copy, named by the edit option, only once editing is chosen", () => {
    draw({ choice: "edit" });

    expect(screen.getByRole("group", { name: "Edit yours" })).toHaveTextContent("The editor.");
  });

  it("shows no editor's copy before editing is chosen", () => {
    draw();

    expect(screen.queryByText("The editor.")).toBeNull();
  });

  it("keeps its question and choices out of the text being edited", () => {
    draw({ choice: "edit" });

    const turva = screen.getByRole("radiogroup").closest("[contenteditable='false']");

    expect(turva).not.toBeNull();
    expect(turva).not.toHaveTextContent("The editor.");
  });

  it("shows each version and offers nothing when read-only", () => {
    draw({
      readOnly: {
        heading: "You changed this part",
        text: "No choice can be made.",
        versions: [{ label: "Yours", content: <PartVersion texts={["Mine."]} /> }],
      },
    });

    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("You changed this part")).toBeInTheDocument();
    expect(screen.getByText("Yours")).toBeInTheDocument();
  });

  // Inside the editor, the text round each radio counts as a target too.
  it("draws its heading bold, as every other card in a clash is", () => {
    draw();

    expect(screen.getByTestId("choice").className).toMatch(/card/);
    expect(css).toMatch(
      /\.card :global\(\.mantine-RadioGroup-label\)\s*{[^}]*font-weight:\s*700;/,
    );
  });

  it("makes each radio the full 24px target WCAG 2.2 AA asks for", () => {
    expect(css).toMatch(
      /\.turva :global\(\.mantine-Radio-root\)\s*{[^}]*--radio-size:\s*var\(--radio-size-md\)\s*!important;/,
    );
  });
});
