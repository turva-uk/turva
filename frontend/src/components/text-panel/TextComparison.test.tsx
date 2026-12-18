/**
 * TextComparison Component Tests
 *
 * The original sits above the edited copy, all in one card with the tick
 * box and "Put back the original", which call their handlers, and an
 * error shows under the box.
 */

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import TextComparison, { type TextComparisonProps } from "./TextComparison";

function renderComparison(props: Partial<TextComparisonProps> = {}) {
  const handlers = { onCheckedChange: vi.fn(), onPutBack: vi.fn() };

  renderWithMantine(
    <TextComparison
      original="Stored words."
      edited="New words."
      checked={false}
      {...handlers}
      {...props}
    />,
  );

  return handlers;
}

describe("TextComparison", () => {
  it("shows the original above the edited copy", () => {
    renderComparison();

    const original = screen.getByRole("group", { name: "Original text" });
    const edited = screen.getByRole("group", {
      name: "Edited text (text causing formatting issues removed)",
    });

    expect(original).toHaveTextContent("Stored words.");
    expect(edited).toHaveTextContent("New words.");
    expect(
      original.compareDocumentPosition(edited) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("holds both copies, the tick box and putting the original back in one card", () => {
    renderComparison();

    const card = screen
      .getByRole("group", { name: "Original text" })
      .closest(".mantine-Card-root");

    expect(card).not.toBeNull();
    expect(card).toContainElement(
      screen.getByRole("group", {
        name: "Edited text (text causing formatting issues removed)",
      }),
    );
    expect(card).toContainElement(
      screen.getByRole("checkbox", { name: "I have checked this part" }),
    );
    expect(card).toContainElement(
      screen.getByRole("button", { name: "Put back the original" }),
    );
  });

  it("never ticks the box for the person, and says when it was ticked", async () => {
    const { onCheckedChange } = renderComparison();
    const box = screen.getByRole("checkbox", { name: "I have checked this part" });

    expect(box).not.toBeChecked();
    await userEvent.click(box);

    expect(onCheckedChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("says when the box was unticked", async () => {
    const { onCheckedChange } = renderComparison({ checked: true });

    await userEvent.click(screen.getByRole("checkbox", { name: "I have checked this part" }));

    expect(onCheckedChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("calls for the original back", async () => {
    const { onPutBack } = renderComparison();

    await userEvent.click(screen.getByRole("button", { name: "Put back the original" }));

    expect(onPutBack).toHaveBeenCalledOnce();
  });

  it("shows an error under the box, read out as the box's description", () => {
    renderComparison({ error: "Check this part, then tick the box." });

    expect(
      screen.getByRole("checkbox", { name: "I have checked this part" }),
    ).toHaveAccessibleDescription("Check this part, then tick the box.");
  });
});
