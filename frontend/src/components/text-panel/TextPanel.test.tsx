import fs from "node:fs";
import path from "node:path";
/**
 * TextPanel Component Tests
 *
 * The panel names itself with its label, shows the label before the text,
 * and draws the variant it is given.
 */

import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import TextPanel from "./TextPanel";

describe("TextPanel", () => {
  it("is a group named by its label, holding its text", () => {
    renderWithMantine(
      <TextPanel label="Original text" variant="filled">
        Stored words.
      </TextPanel>,
    );

    const group = screen.getByRole("group", { name: "Original text" });

    expect(within(group).getByText("Stored words.")).toBeInTheDocument();
  });

  it("puts the label first, so a screen reader meets it before the text", () => {
    renderWithMantine(
      <TextPanel label="Edited text" variant="outlined">
        New words.
      </TextPanel>,
    );

    const group = screen.getByRole("group", { name: "Edited text" });

    expect(group.textContent).toBe("Edited textNew words.");
  });

  // As a form field's label: above the box and outside it, never inside
  // at the top right.
  it("puts the label above the box, outside it, on the left", () => {
    renderWithMantine(
      <TextPanel label="Original text" variant="filled">
        Words.
      </TextPanel>,
    );

    const box = screen.getByTestId("text-panel");
    const label = screen.getByText("Original text");

    expect(box).not.toContainElement(label);
    expect(box).toHaveTextContent(/^Words\.$/);
    expect(label.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(label).not.toHaveStyle({ textAlign: "right" });
  });

  // jsdom lays nothing out, so this reads the rule: the gap a field's
  // label has over its field, as `TextAreaField` sets it.
  it("sits the label as close over the box as a field's label sits over its field", () => {
    const css = fs.readFileSync(path.join(import.meta.dirname, "TextPanel.module.css"), "utf8");
    const labelled = /\.labelled \{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(labelled).toContain("gap: 0.25rem");
  });

  it.each(["filled", "outlined"] as const)("draws the %s variant", (variant) => {
    renderWithMantine(
      <TextPanel label="Text" variant={variant}>
        Words.
      </TextPanel>,
    );

    expect(screen.getByTestId("text-panel")).toHaveAttribute("data-variant", variant);
  });
});
