import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import GuideScreenshot from "./GuideScreenshot";

const IMAGE = "guides/sample/01-a-step.png";

const HIGHLIGHTS = [
  { box: { x: 0.1, y: 0.2, width: 0.3, height: 0.05 }, action: "type" },
  { box: { x: 0.6, y: 0.8, width: 0.1, height: 0.04 }, action: "press" },
] as const;

describe("GuideScreenshot", () => {
  it("shows the picture with its alt text", () => {
    renderWithMantine(
      <GuideScreenshot image={IMAGE} alt="The create page" highlights={HIGHLIGHTS} />,
    );

    expect(screen.getByRole("img", { name: "The create page" })).toHaveAttribute(
      "src",
      `/${IMAGE}`,
    );
  });

  it("waits for the picture before drawing its highlights", () => {
    renderWithMantine(
      <GuideScreenshot image={IMAGE} alt="The create page" highlights={HIGHLIGHTS} />,
    );

    expect(screen.queryByText("Type here")).not.toBeInTheDocument();

    fireEvent.load(screen.getByRole("img", { name: "The create page" }));

    expect(screen.getByText("Type here")).toBeInTheDocument();
    expect(screen.getByText("Press this")).toBeInTheDocument();
  });

  it("draws each highlight where it was recorded, in order", () => {
    renderWithMantine(
      <GuideScreenshot image={IMAGE} alt="The create page" highlights={HIGHLIGHTS} />,
    );

    fireEvent.load(screen.getByRole("img", { name: "The create page" }));

    const buttons = screen.getAllByRole("button", { name: /Press to hide the highlight/ });
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Type here. Press to hide the highlight for ten seconds.",
      "Press this. Press to hide the highlight for ten seconds.",
    ]);
    expect(buttons[0]).toHaveStyle({ left: "calc(10% + -8px)", top: "calc(20% + -8px)" });
  });

  it("shows the picture alone when nothing was recorded", () => {
    renderWithMantine(<GuideScreenshot image={IMAGE} alt="The create page" highlights={[]} />);

    fireEvent.load(screen.getByRole("img", { name: "The create page" }));

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("puts every label on a white patch, so it never crosses the page's text", () => {
    renderWithMantine(
      <GuideScreenshot image={IMAGE} alt="The create page" highlights={HIGHLIGHTS} />,
    );

    fireEvent.load(screen.getByRole("img", { name: "The create page" }));

    for (const label of [screen.getByText("Type here"), screen.getByText("Press this")]) {
      expect(label.className).toMatch(/onWhite/);
    }
  });
});
