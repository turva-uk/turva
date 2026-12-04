import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import { isPlaceholder, JOURNEY } from "./journey";
import UnderConstruction, { UNDER_CONSTRUCTION } from "./UnderConstruction";

const ABOUT =
  "This story will show the CSO signing the safety case off. Turva has no sign-off step yet.";

describe("UnderConstruction", () => {
  it("says the story is under construction, and what it will show", () => {
    renderWithMantine(<UnderConstruction about={ABOUT} />);

    expect(screen.getByRole("heading", { name: UNDER_CONSTRUCTION })).toBeInTheDocument();
    expect(screen.getByText(ABOUT)).toBeInTheDocument();
  });
});

describe("isPlaceholder", () => {
  it("finds no story still to be written, now every story is built", () => {
    const placeholders = JOURNEY.filter(isPlaceholder).map((story) => story.number);

    expect(placeholders).toEqual([]);
  });
});
