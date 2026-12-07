/**
 * UserStoryStep tests, with the step types and the story helper beside
 * them, and checks on the journey: it has a story for each of its fourteen
 * steps, numbered and titled in Storybook as in the journey; every
 * screenshot a story names is on disk, with each step's story named after
 * it in order; and the specs take exactly the screenshots the stories
 * show, each once.
 */

import fs from "fs";
import path from "path";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import { HIGHLIGHTED_IMAGES, highlightBoxes } from "./highlights";
import { isPlaceholder, JOURNEY, type BuiltStory } from "./journey";
import { exportName, linkName } from "./stepStory";
import { SIGN_IN } from "./signIn";
import { isMadeUpStep, SOURCE_LABELS, type MadeUpStep, type ScreenshotStep } from "./steps";
import UserStoryStep from "./UserStoryStep";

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
  });

  it("renders a made-up view live, with no screenshot", () => {
    renderWithMantine(<UserStoryStep step={MADE_UP} number={1} total={3} />);

    expect(screen.getByText("Sample organisation form")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it.each([
    ["a screenshot", SCREENSHOT, SOURCE_LABELS.real],
    ["a made-up page", MADE_UP, SOURCE_LABELS.mockUp],
    ["a terminal", { ...MADE_UP, plain: true, terminal: true }, SOURCE_LABELS.terminal],
  ])("says beneath %s, on the right, what it is", (_kind, step, label) => {
    renderWithMantine(<UserStoryStep step={step} number={1} total={1} />);

    const source = screen.getByText(label);
    const picture = document.querySelector("[data-highlight-area]");

    expect(source).toHaveStyle({ textAlign: "right" });
    expect(picture?.compareDocumentPosition(source)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows a plain made-up view without the dashed edge", () => {
    renderWithMantine(
      <UserStoryStep step={{ ...MADE_UP, plain: true }} number={1} total={1} />,
    );

    expect(screen.getByText("Sample organisation form").closest("[class*=madeUp]")).toBeNull();
  });

  it("puts any other made-up view inside the dashed edge", () => {
    renderWithMantine(<UserStoryStep step={MADE_UP} number={1} total={1} />);

    expect(
      screen.getByText("Sample organisation form").closest("[class*=madeUp]"),
    ).not.toBeNull();
  });

  it("shows a screenshot's highlights only once the picture has loaded", () => {
    const [step] = SIGN_IN;

    if (step === undefined || isMadeUpStep(step)) {
      throw new Error("Story 3 should start with a highlighted screenshot");
    }

    renderWithMantine(<UserStoryStep step={step} number={1} total={3} />);

    expect(screen.queryByText("Complete")).not.toBeInTheDocument();

    fireEvent.load(screen.getByRole("img", { name: `Screenshot: ${step.title}` }));

    expect(screen.getAllByText("Complete")).toHaveLength(2);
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

/** The folder the stories are in, and the one their screenshot specs are in. */
const STORIES = path.join(FRONTEND, "src/stories/user-stories");
const SPECS = path.join(FRONTEND, "e2e/user-stories");

/** The source of story *number*'s file: Journey<number><Name>.stories.tsx. */
function storiesSource(number: number): string {
  const files = fs
    .readdirSync(STORIES)
    .filter((file) => new RegExp(`^Journey${number}[A-Z]\\w*\\.stories\\.tsx$`).test(file));

  expect(files).toHaveLength(1);

  return fs.readFileSync(path.join(STORIES, files[0] ?? ""), "utf8");
}

/** The screenshots a story's steps name, leaving out its made-up views. */
function screenshotsOf(steps: BuiltStory["steps"]): string[] {
  return steps.flatMap((step) => (isMadeUpStep(step) ? [] : [step.image]));
}

/** The screenshots *spec* takes, in the order it takes them. */
function takenBy(spec: string): string[] {
  const source = fs.readFileSync(path.join(SPECS, spec), "utf8");
  const folder = spec.replace(/\.spec\.ts$/, "");

  return [...source.matchAll(/\$\{STORY\}\/([\w-]+)`/g)].map(
    (match) => `user-stories/${folder}/${match[1]}.png`,
  );
}

const BUILT = JOURNEY.filter((story): story is BuiltStory => !isPlaceholder(story));

describe("the highlights", () => {
  const asking = BUILT.flatMap((story) =>
    story.steps.flatMap((step) =>
      !isMadeUpStep(step) && step.highlight
        ? [{ image: step.image, labels: [step.highlight].flat().length }]
        : [],
    ),
  );
  const highlighted = asking.map(({ image }) => image);

  it("has a recorded box for every highlight a step asks for, one each", () => {
    const mismatched = asking.filter(
      ({ image, labels }) => highlightBoxes(image).length !== labels,
    );

    expect(mismatched).toEqual([]);
  });

  it("keeps no box that a step does not ask for", () => {
    expect([...HIGHLIGHTED_IMAGES].sort()).toEqual([...highlighted].sort());
  });
});

describe("the journey", () => {
  it("has fourteen stories, numbered in order", () => {
    expect(JOURNEY.map((story) => story.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    ]);
  });

  it.each(JOURNEY)("lists story $number in Storybook by its number and title", (story) => {
    const source = storiesSource(story.number);

    expect(source).toContain(`const TITLE = "User stories/${story.number}. ${story.title}";`);
  });

  it("shows every screenshot the specs take, each once, in the order taken", () => {
    const specs = fs
      .readdirSync(SPECS)
      .filter((file) => file.endsWith(".spec.ts"))
      .sort((a, b) => a.localeCompare(b, "en-GB"));
    // The specs in the order the journey shows their screenshots.
    const inJourneyOrder = [
      "someone-signs-in.spec.ts",
      "cso-adds-a-colleague.spec.ts",
      "cso-adds-the-suppliers-dcb0129.spec.ts",
      "cso-checks-what-turva-read.spec.ts",
      "cso-adds-a-hazard.spec.ts",
      "cso-adds-a-mitigation.spec.ts",
      "someone-downloads-the-file.spec.ts",
    ];

    expect(specs).toEqual([...inJourneyOrder].sort((a, b) => a.localeCompare(b, "en-GB")));
    expect(BUILT.flatMap((story) => screenshotsOf(story.steps))).toEqual(
      inJourneyOrder.flatMap(takenBy),
    );
  });
});

describe.each(BUILT)("user story $number, $title", ({ number, steps }) => {
  it("has a screenshot on disk for every step that names one", () => {
    const missing = screenshotsOf(steps).filter(
      (image) => !fs.existsSync(path.join(FRONTEND, "public", image)),
    );

    expect(missing).toEqual([]);
  });

  it("names each step's story after the step, in order", () => {
    const source = storiesSource(number);
    const named = [...source.matchAll(/^ {2}name: "(.+)",$/gm)].map((match) => match[1]);
    const exported = [...source.matchAll(/^export const (Step\d+): Story/gm)].map(
      (match) => match[1],
    );

    expect(named).toEqual(steps.map((step, index) => `${index + 1}. ${step.title}`));
    expect(exported).toEqual(steps.map((_, index) => exportName(index)));
  });
});

describe.each(JOURNEY.filter(isPlaceholder))("user story $number, $title", ({ number }) => {
  it("is one page, under construction", () => {
    const source = storiesSource(number);

    expect([...source.matchAll(/^export const (\w+): Story/gm)].map((m) => m[1])).toEqual([
      "Placeholder",
    ]);
    expect(source).toContain('name: "Under construction",');
  });
});
