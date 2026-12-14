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

  it("puts its label, detail and buttons in the strip, and the document's text beneath it", () => {
    renderWithMantine(
      <ChangeMark
        tone="mine"
        label="Your change, carried over"
        detail={<span>Keep it or drop it.</span>}
        actions={<button type="button">Keep</button>}
      >
        Fictional text.
      </ChangeMark>,
    );

    const strip = document.querySelector("[data-change-strip]");

    expect(strip).toHaveAttribute("contenteditable", "false");
    expect(strip).toHaveTextContent("Your change, carried over");
    expect(strip).toHaveTextContent("Keep it or drop it.");
    expect(strip).toContainElement(screen.getByRole("button", { name: "Keep" }));
    expect(strip).not.toHaveTextContent("Fictional text.");
    expect(screen.getByRole("group")).toHaveTextContent("Fictional text.");
  });

  it("gives a clash a tone of its own, shown by its bar, with no icon", () => {
    renderWithMantine(<ChangeMark tone="clash" label="You both changed this" />);

    expect(screen.getByRole("group")).toHaveAttribute("data-tone", "clash");
    expect(screen.getByRole("group").querySelector("svg")).toBeNull();
  });
});
