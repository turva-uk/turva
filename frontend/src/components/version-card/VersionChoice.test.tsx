/**
 * VersionChoice tests: the version card a person decides in.
 */

import fs from "node:fs";
import path from "node:path";

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { QuotedText } from "@/components/text-panel";
import { statusColours } from "@/styles/semanticColours";
import { renderWithMantine } from "@/test/test-utils";
import VersionChoice, { type VersionChoiceProps } from "./VersionChoice";

const css = fs.readFileSync(
  path.join(import.meta.dirname, "VersionChoice.module.css"),
  "utf-8",
);

function draw(props: Partial<VersionChoiceProps> = {}) {
  const onChoose = vi.fn();

  renderWithMantine(
    <VersionChoice
      description="You changed this part."
      options={[
        { value: "mine", label: "Keep yours", detail: <QuotedText>Mine.</QuotedText> },
        { value: "theirs", label: "Keep theirs", detail: <QuotedText>Theirs.</QuotedText> },
        { value: "edit", label: "Edit yours" },
      ]}
      choice={null}
      onChoose={onChoose}
      data-testid="choice"
      {...props}
    >
      The editor.
    </VersionChoice>,
  );

  return onChoose;
}

describe("VersionChoice", () => {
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

  it("asks the question it is given, such as with a field's name heard first", () => {
    draw({ label: "Cause: Choose which to keep" });

    expect(
      screen.getByRole("radiogroup", { name: "Cause: Choose which to keep" }),
    ).toBeInTheDocument();
  });

  it("reads each version with its option", () => {
    draw();

    expect(screen.getByRole("radio", { name: "Keep yours" })).toHaveAccessibleDescription(
      "Mine.",
    );
    expect(screen.getByRole("radio", { name: "Keep theirs" })).toHaveAccessibleDescription(
      "Theirs.",
    );
  });

  it("calls onChoose for a new choice, never for the one already made", async () => {
    const user = userEvent.setup();
    const onChoose = draw({ choice: "mine" });

    await user.click(screen.getByRole("radio", { name: "Keep yours" }));
    expect(onChoose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("radio", { name: "Keep theirs" }));
    expect(onChoose).toHaveBeenCalledWith("theirs");
  });

  it("shows what to edit after the choices, only once editing is chosen", () => {
    draw({ choice: "edit" });

    expect(screen.getByText("The editor.")).toBeInTheDocument();
    expect(screen.getByRole("radiogroup")).not.toHaveTextContent("The editor.");
  });

  it("draws the part to edit as a text field is, with the input's fill and border", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "VersionChoice.module.css"),
      "utf-8",
    );
    const box = css.match(/\n\.editing \{([^}]*)\}/)?.[1];

    // The same fill a text field has: white in light mode, the input purple in dark.
    expect(box).toContain("background-color: var(--mantine-color-default);");
    expect(css).toMatch(
      /\[data-mantine-color-scheme="dark"\] \.editing \{\s*border-color: var\(--mantine-color-primary-9\);/,
    );
    expect(css).toMatch(
      /\.editing:focus-within \{\s*border-color: var\(--mantine-color-primary-4\);/,
    );
  });

  it("shows nothing to edit before editing is chosen", () => {
    draw();

    expect(screen.queryByText("The editor.")).toBeNull();
  });

  it("shows nothing to edit without an edit option", () => {
    draw({
      choice: "edit",
      options: [{ value: "mine", label: "Keep yours" }],
    });

    expect(screen.queryByText("The editor.")).toBeNull();
  });

  it("names the part being edited by the edit option inside the editor", () => {
    draw({ choice: "edit", inDocument: true });

    expect(screen.getByRole("group", { name: "Edit yours" })).toHaveTextContent("The editor.");
  });

  it("keeps its question and choices out of the text being edited inside the editor", () => {
    draw({ choice: "edit", inDocument: true });

    const turva = screen.getByRole("radiogroup").closest("[contenteditable='false']");

    expect(turva).not.toBeNull();
    expect(turva).not.toHaveTextContent("The editor.");
    expect(css).toMatch(/\.choice\[data-in-document\] \.turva\s*{[^}]*user-select:\s*none;/);
  });

  it("leaves a form field to name itself outside the editor", () => {
    draw({ choice: "edit" });

    expect(screen.queryByRole("group", { name: "Edit yours" })).toBeNull();
    expect(screen.getByRole("radiogroup").closest("[contenteditable='false']")).toBeNull();
  });

  it("says in red under the choices when a save was tried before choosing", () => {
    draw({ error: "Choose which to keep." });

    expect(screen.getByText("Choose which to keep.")).toBeInTheDocument();
    expect(screen.getByRole("radiogroup")).toHaveAccessibleDescription(
      /Choose which to keep\./,
    );
  });

  it("says nothing in red before a save is tried", () => {
    draw();

    expect(screen.queryByText("Choose which to keep.")).toBeNull();
  });

  it("shows each version and offers nothing when read-only, named by its heading", () => {
    draw({
      readOnly: {
        heading: "You changed this part",
        text: "No choice can be made.",
        versions: [{ label: "Yours", content: <QuotedText>Mine.</QuotedText> }],
      },
    });

    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("group", { name: "You changed this part" })).toHaveTextContent(
      "No choice can be made.YoursMine.",
    );
  });

  it("keeps a read-only card's words out of the text being edited inside the editor", () => {
    draw({
      inDocument: true,
      readOnly: {
        heading: "You changed this part",
        text: "No choice can be made.",
        versions: [{ label: "Yours", content: <QuotedText>Mine.</QuotedText> }],
      },
    });

    expect(screen.getByText("Yours").closest("[contenteditable='false']")).not.toBeNull();
  });

  it("draws its heading bold, as every other version card's title is", () => {
    expect(css).toMatch(
      /\.choice :global\(\.mantine-RadioGroup-label\)\s*{[^}]*font-weight:\s*700;/,
    );
  });

  // Inside the editor, the text round each radio counts as a target too.
  it("makes each radio the full 24px target WCAG 2.2 AA asks for", () => {
    expect(css).toMatch(
      /\.choice :global\(\.mantine-Radio-root\)\s*{[^}]*--radio-size:\s*var\(--radio-size-md\)\s*!important;/,
    );
  });

  it("lines what to edit up with the version boxes", () => {
    expect(css).toMatch(
      /\.editor\s*{[^}]*padding-inline:\s*calc\(\s*var\(--mantine-spacing-sm\) \+ var\(--radio-size-md, 1\.25rem\) \+ var\(--mantine-spacing-sm\)\s*\)\s*var\(--mantine-spacing-sm\);/,
    );
  });
});
