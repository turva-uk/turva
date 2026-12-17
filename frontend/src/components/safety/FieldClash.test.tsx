/**
 * FieldClash: a field the person and somebody else both changed, with
 * both values and who saved theirs, and a choice of which to keep.
 */

import fs from "node:fs";
import path from "node:path";

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SavedChange } from "@/api/types";
import { renderWithMantine } from "@/test/test-utils";

import { statusColours } from "@/styles/semanticColours";
import FieldClash from "./FieldClash";

// The stripe is `BaseCard`'s, shared with every card that has one.
const css = fs.readFileSync(
  path.join(import.meta.dirname, "..", "base-card", "BaseCard.module.css"),
  "utf-8",
);

const commit: SavedChange = {
  short_sha: "0123abcd",
  subject: "feat(HAZ-001): update hazard - Fictional delayed review",
  author_name: "Sam Okafor",
  author_email: "s.okafor@riverbank.example.nhs.uk",
  committed_at: "2026-12-14T10:30:00Z",
  by_you: false,
};

describe("FieldClash", () => {
  // The same gentle note of what to do as `GuidanceNote`: its info stripe,
  // in `fg`, since every status fill is below 3:1 on the dark card.
  it.each([false, true])(
    "draws GuidanceNote's info stripe down its left edge, read-only %s",
    (readOnly) => {
      renderWithMantine(
        <FieldClash
          label="Cause"
          mine="Batch review"
          theirs="Overnight batch review"
          by={commit}
          choice={null}
          onChoose={vi.fn()}
          readOnly={readOnly}
        />,
      );

      const style = screen.getByTestId("field-clash").getAttribute("style") ?? "";

      expect(style).toContain(`--base-card-stripe: ${statusColours.info.fg}`);
      expect(css).toMatch(/\.card\[data-stripe\]::before\s*{[^}]*inset-inline-start:\s*0;/);
      expect(css).toMatch(
        /\.card\[data-stripe\]::before\s*{[^}]*background-color:\s*var\(--base-card-stripe\);/,
      );
    },
  );

  it("puts the field's own label above the card, as every other field's is", () => {
    renderWithMantine(
      <FieldClash
        label="Cause"
        mine="Batch review"
        theirs="Overnight batch review"
        by={commit}
        choice={null}
        onChoose={vi.fn()}
      />,
    );

    const card = screen.getByTestId("field-clash");

    expect(screen.getByRole("group", { name: "Cause" })).toContainElement(card);
    expect(within(card).queryByText("Cause")).toBeNull();
    expect(within(card).getByText("Choose which to keep")).toBeVisible();
    // The question is still heard with the field's name.
    expect(
      screen.getByRole("radiogroup", { name: "Cause: Choose which to keep" }),
    ).toBeInTheDocument();
  });

  it("puts each value in a box of its own, read with its option", () => {
    renderWithMantine(
      <FieldClash
        label="Hazard title"
        mine="hazard-test-1-5"
        theirs="hazard-test-1-4"
        by={commit}
        choice={null}
        onChoose={vi.fn()}
      />,
    );

    const boxes = screen.getAllByTestId("quoted-text");

    expect(boxes.map((box) => box.textContent)).toEqual(["hazard-test-1-5", "hazard-test-1-4"]);
    expect(
      screen.getByRole("radio", { name: /Keep your version/ }),
    ).toHaveAccessibleDescription("hazard-test-1-5");
    expect(
      screen.getByRole("radio", { name: /Keep Sam Okafor's version/ }),
    ).toHaveAccessibleDescription("hazard-test-1-4");
  });

  it("keeps each value's lines, so a value typed on two lines shows on two", () => {
    renderWithMantine(
      <FieldClash
        label="Cause"
        mine={"Two patients share a name\n\nAnita was here"}
        theirs={"Two patients share a name\n\nOlly was here"}
        by={commit}
        choice={null}
        onChoose={vi.fn()}
      />,
    );

    for (const box of screen.getAllByTestId("quoted-text")) {
      const text = box.querySelector("p");

      expect(text?.textContent).toContain("\n\n");
      expect(text).toHaveStyle({ whiteSpace: "pre-wrap" });
    }
  });

  it("says you, not your own name, when the newer save was yours", () => {
    renderWithMantine(
      <FieldClash
        label="Hazard title"
        mine="hazard-test-1-5"
        theirs="hazard-test-1-4"
        by={{ ...commit, author_name: "Dr Anita Patel", by_you: true }}
        choice={null}
        onChoose={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        /^You changed this here, and you also saved a different change to it elsewhere on 14 Dec 2026/,
      ),
    ).toBeVisible();
    expect(screen.getByRole("radio", { name: "Keep this form's version" })).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: "Keep the version you saved" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Dr Anita Patel/)).toBeNull();
  });

  it("says you when read-only too, and keeps each value in its box", () => {
    renderWithMantine(
      <FieldClash
        label="Hazard title"
        mine="hazard-test-1-5"
        theirs="hazard-test-1-4"
        by={{ ...commit, by_you: true }}
        choice={null}
        onChoose={vi.fn()}
        readOnly
      />,
    );

    expect(screen.getByRole("group", { name: "Hazard title" })).toBeVisible();
    expect(screen.getByText("You changed this in two places")).toBeVisible();
    expect(screen.getByText(/^You saved a different change to it elsewhere on/)).toBeVisible();
    expect(screen.getByText("The version you saved")).toBeVisible();
    expect(screen.getAllByTestId("quoted-text").map((box) => box.textContent)).toEqual([
      "hazard-test-1-5",
      "hazard-test-1-4",
    ]);
  });

  it("shows both values, names who saved theirs, and hands back the choice", async () => {
    const onChoose = vi.fn();
    renderWithMantine(
      <FieldClash
        label="Cause"
        mine="Batch review"
        theirs="Overnight batch review"
        by={commit}
        choice={null}
        onChoose={onChoose}
      />,
    );

    expect(
      screen.getByRole("radiogroup", { name: /Cause: choose which to keep/i }),
    ).toBeVisible();
    expect(screen.getByText(/Sam Okafor saved a change to it on 14 Dec 2026/)).toBeVisible();
    expect(screen.getByRole("radio", { name: /Keep your version/ })).not.toBeChecked();
    expect(screen.getByText("Batch review")).toBeInTheDocument();
    expect(screen.getByText("Overnight batch review")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: /Keep Sam Okafor's version/ }));

    expect(onChoose).toHaveBeenCalledWith("theirs");
  });

  it("says an empty value was left blank, and names nobody when Turva could not say who", () => {
    renderWithMantine(
      <FieldClash
        label="Risk justification or closure reason"
        mine=""
        theirs="Daily review"
        by={null}
        choice="mine"
        onChoose={vi.fn()}
      />,
    );

    expect(screen.getByText("Left blank")).toBeInTheDocument();
    expect(
      screen.getByText(/Somebody else saved a change to it, after you opened the form/),
    ).toBeVisible();
    expect(screen.getByRole("radio", { name: /Keep the newer version/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Keep your version/ })).toBeChecked();
  });

  // Drawn by VersionChoice, as a narrative part's decision is, so the two match.
  it("draws its heading bold and each radio the full 24px, as a narrative part's choice does", () => {
    const choice = fs.readFileSync(
      path.join(import.meta.dirname, "..", "version-card", "VersionChoice.module.css"),
      "utf-8",
    );
    renderWithMantine(
      <FieldClash
        label="Cause"
        mine="Batch review"
        theirs="Overnight batch review"
        by={commit}
        choice={null}
        onChoose={vi.fn()}
      />,
    );

    expect(screen.getByRole("radiogroup").closest("[class*='choice']")).not.toBeNull();
    expect(choice).toMatch(
      /\.choice :global\(\.mantine-RadioGroup-label\)\s*{[^}]*font-weight:\s*700;/,
    );
    expect(choice).toMatch(
      /\.choice :global\(\.mantine-Radio-root\)\s*{[^}]*--radio-size:\s*var\(--radio-size-md\)\s*!important;/,
    );
  });

  it("shows both values as text, and allows no choice, when read-only", () => {
    renderWithMantine(
      <FieldClash
        label="Cause"
        mine="Batch review"
        theirs="Overnight batch review"
        by={commit}
        choice={null}
        onChoose={vi.fn()}
        readOnly
      />,
    );

    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("Batch review")).toBeVisible();
    expect(screen.getByText("Overnight batch review")).toBeVisible();
    expect(screen.getByText(/no choice can be made/)).toBeVisible();
  });

  describe("editing your version", () => {
    const editor = <textarea aria-label="Cause" defaultValue="Batch review" />;

    it("offers to edit your version, with no field until that is chosen", async () => {
      const onChoose = vi.fn();
      renderWithMantine(
        <FieldClash
          label="Cause"
          mine="Batch review"
          theirs="Overnight batch review"
          by={commit}
          choice={null}
          onChoose={onChoose}
          editor={editor}
        />,
      );

      expect(screen.getAllByRole("radio")).toHaveLength(3);
      expect(screen.queryByRole("textbox", { name: "Cause" })).toBeNull();

      await userEvent.click(screen.getByRole("radio", { name: "Edit your version" }));

      expect(onChoose).toHaveBeenCalledWith("edit");
    });

    it("shows the field in the card, after the choices, once chosen", () => {
      renderWithMantine(
        <FieldClash
          label="Cause"
          mine="Batch review"
          theirs="Overnight batch review"
          by={commit}
          choice="edit"
          onChoose={vi.fn()}
          editor={editor}
        />,
      );

      const card = screen.getByTestId("field-clash");
      const field = within(card).getByRole("textbox", { name: "Cause" });

      expect(screen.getByRole("radio", { name: "Edit your version" })).toBeChecked();
      // After the choices, never inside one, so it is heard as the field.
      expect(within(screen.getByRole("radiogroup")).queryByRole("textbox")).toBeNull();
      expect(field).toHaveValue("Batch review");
    });

    it("says this form's version when the newer save was yours", () => {
      renderWithMantine(
        <FieldClash
          label="Cause"
          mine="Batch review"
          theirs="Overnight batch review"
          by={{ ...commit, by_you: true }}
          choice={null}
          onChoose={vi.fn()}
          editor={editor}
        />,
      );

      expect(
        screen.getByRole("radio", { name: "Edit this form's version" }),
      ).toBeInTheDocument();
    });

    it("offers only the two versions without a field to edit", () => {
      renderWithMantine(
        <FieldClash
          label="Cause"
          mine="Batch review"
          theirs="Overnight batch review"
          by={commit}
          choice={null}
          onChoose={vi.fn()}
        />,
      );

      expect(screen.getAllByRole("radio")).toHaveLength(2);
    });

    it("shows no field when read-only, even if editing was chosen", () => {
      renderWithMantine(
        <FieldClash
          label="Cause"
          mine="Batch review"
          theirs="Overnight batch review"
          by={commit}
          choice="edit"
          onChoose={vi.fn()}
          editor={editor}
          readOnly
        />,
      );

      expect(screen.queryByRole("textbox")).toBeNull();
    });
  });
});
