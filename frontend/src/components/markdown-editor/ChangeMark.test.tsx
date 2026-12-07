import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import ChangeMark from "./ChangeMark";

describe("ChangeMark", () => {
  it("names its stretch by its label, so a screen reader hears whose change it is", () => {
    renderWithMantine(
      <ChangeMark tone="theirs" label="Changed by Joseph Okafor">
        Fictional text.
      </ChangeMark>,
    );

    expect(screen.getByRole("group", { name: "Changed by Joseph Okafor" })).toHaveTextContent(
      "Fictional text.",
    );
  });

  it("says whose change it is in the tone, which sets the bar's colour", () => {
    renderWithMantine(<ChangeMark tone="mine" label="Your change, carried over" />);

    expect(screen.getByRole("group")).toHaveAttribute("data-tone", "mine");
  });
});
