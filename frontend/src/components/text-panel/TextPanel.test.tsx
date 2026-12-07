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

  it.each(["filled", "outlined"] as const)("draws the %s variant", (variant) => {
    renderWithMantine(
      <TextPanel label="Text" variant={variant}>
        Words.
      </TextPanel>,
    );

    expect(screen.getByTestId("text-panel")).toHaveAttribute("data-variant", variant);
  });
});
