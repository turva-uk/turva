/**
 * UserStoryStep tests, with the step types and the story helper beside
 * them, and a check on each real story: every screenshot its steps name is
 * on disk, each step's story is named after it in order, and the spec that
 * takes the screenshots names the same files.
 */

import fs from "fs";
import path from "path";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import { CSO_ADDS_A_COLLEAGUE } from "./csoAddsAColleague";
import { CSO_ADDS_A_HAZARD } from "./csoAddsAHazard";
import { CSO_ADDS_A_MITIGATION } from "./csoAddsAMitigation";
import { CSO_GETTING_STARTED } from "./csoGettingStarted";
import { exportName, linkName } from "./stepStory";
import { isMadeUpStep, type MadeUpStep, type ScreenshotStep, type Step } from "./steps";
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

/** The frontend folder, found from this file, wherever Vitest is run from. */
const FRONTEND = path.resolve(import.meta.dirname, "../../..");

/** Each real user story: its steps, its story file and the spec that takes it. */
const STORIES: { name: string; steps: readonly Step[]; stories: string; spec: string }[] = [
  {
    name: "CSO getting started",
    steps: CSO_GETTING_STARTED,
    stories: "CsoGettingStarted.stories.tsx",
    spec: "cso-getting-started",
  },
  {
    name: "CSO adds a hazard",
    steps: CSO_ADDS_A_HAZARD,
    stories: "CsoAddsAHazard.stories.tsx",
    spec: "cso-adds-a-hazard",
  },
  {
    name: "CSO adds a mitigation",
    steps: CSO_ADDS_A_MITIGATION,
    stories: "CsoAddsAMitigation.stories.tsx",
    spec: "cso-adds-a-mitigation",
  },
  {
    name: "CSO adds a colleague",
    steps: CSO_ADDS_A_COLLEAGUE,
    stories: "CsoAddsAColleague.stories.tsx",
    spec: "cso-adds-a-colleague",
  },
];

/** The screenshots a story's steps name, leaving out its made-up views. */
function screenshotsOf(steps: readonly Step[]): string[] {
  return steps.flatMap((step) => (isMadeUpStep(step) ? [] : [step.image]));
}

describe.each(STORIES)("the user story $name", ({ steps, stories, spec }) => {
  it("has a screenshot on disk for every step that names one", () => {
    const missing = screenshotsOf(steps).filter(
      (image) => !fs.existsSync(path.join(FRONTEND, "public", image)),
    );

    expect(missing).toEqual([]);
  });

  it("names each step's story after the step, in order", () => {
    const source = fs.readFileSync(
      path.join(FRONTEND, "src/stories/user-stories", stories),
      "utf8",
    );
    const named = [...source.matchAll(/^ {2}name: "(.+)",$/gm)].map((match) => match[1]);
    const exported = [...source.matchAll(/^export const (Step\d+): Story/gm)].map(
      (match) => match[1],
    );

    expect(named).toEqual(steps.map((step, index) => `${index + 1}. ${step.title}`));
    expect(exported).toEqual(steps.map((_, index) => exportName(index)));
  });

  it("names the same screenshots as the spec that takes them", () => {
    const source = fs.readFileSync(
      path.join(FRONTEND, `e2e/user-stories/${spec}.spec.ts`),
      "utf8",
    );
    const taken = [...source.matchAll(/\$\{STORY\}\/([\w-]+)`/g)].map(
      (match) => `user-stories/${spec}/${match[1]}.png`,
    );

    expect(screenshotsOf(steps)).toEqual(taken);
  });
});
