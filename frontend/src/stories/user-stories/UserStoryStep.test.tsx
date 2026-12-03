/**
 * UserStoryStep tests, with the step types and the story helper beside
 * them. Phase 2 of the user stories plan adds the checks on each real
 * story: its screenshots on disk, its story names, and its spec.
 */

import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import { exportName, linkName } from "./stepStory";
import { isMadeUpStep, type MadeUpStep, type ScreenshotStep } from "./steps";
import UserStoryStep, { MADE_UP_NOTE } from "./UserStoryStep";

const SCREENSHOT: ScreenshotStep = {
  title: "The CSO signs in",
  caption: "The story starts with the CSO.",
  image: "user-stories/example/01-sign-in.png",
};

const MADE_UP: MadeUpStep = {
  title: "The operator creates the organisation",
  caption: "Turva has no page for this yet.",
  view: () => <p>Sample organisation form</p>,
};

describe("UserStoryStep", () => {
  it("says which step it is, and what happens", () => {
    renderWithMantine(<UserStoryStep step={SCREENSHOT} number={1} total={14} />);

    expect(
      screen.getByRole("heading", { name: "Step 1 of 14: The CSO signs in" }),
    ).toBeInTheDocument();
    expect(screen.getByText("The story starts with the CSO.")).toBeInTheDocument();
  });

  it("shows the screenshot, named for the step, from beneath public/", () => {
    renderWithMantine(<UserStoryStep step={SCREENSHOT} number={1} total={14} />);

    expect(screen.getByRole("img", { name: "Screenshot: The CSO signs in" })).toHaveAttribute(
      "src",
      `${import.meta.env.BASE_URL}user-stories/example/01-sign-in.png`,
    );
    expect(screen.queryByText(MADE_UP_NOTE)).not.toBeInTheDocument();
  });

  it("renders a made-up view beneath its note, with no screenshot", () => {
    renderWithMantine(<UserStoryStep step={MADE_UP} number={1} total={3} />);

    expect(screen.getByText(MADE_UP_NOTE)).toBeInTheDocument();
    expect(screen.getByText("Sample organisation form")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("carries the navigation, wired to the steps either side", () => {
    renderWithMantine(
      <UserStoryStep step={SCREENSHOT} number={2} total={14} onBack={vi.fn()} />,
    );

    expect(screen.getByRole("button", { name: "Previous step" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
  });
});

describe("isMadeUpStep", () => {
  it("tells a made-up step from a screenshot", () => {
    expect(isMadeUpStep(MADE_UP)).toBe(true);
    expect(isMadeUpStep(SCREENSHOT)).toBe(false);
  });
});

describe("stepStory's names", () => {
  it("names each step's export with two digits", () => {
    expect(exportName(0)).toBe("Step01");
    expect(exportName(11)).toBe("Step12");
  });

  it("links by the name Storybook reads from the export", () => {
    expect(linkName(0)).toBe("Step 01");
    expect(linkName(11)).toBe("Step 12");
  });
});
