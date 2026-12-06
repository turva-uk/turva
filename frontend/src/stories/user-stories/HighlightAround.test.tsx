import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import HighlightAround from "./HighlightAround";

describe("HighlightAround", () => {
  it("draws the highlight round the element it wraps, with its label", () => {
    renderWithMantine(
      <HighlightAround label="Press this" inline>
        <button type="button">Upload</button>
      </HighlightAround>,
    );

    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Press this\./ })).toHaveStyle({
      left: "calc(0% + -8px)",
      width: "calc(100% + 16px)",
    });
  });
});
