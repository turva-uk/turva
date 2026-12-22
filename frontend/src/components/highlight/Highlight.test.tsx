import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import Highlight, { HIDE_FOR_MS, HIDE_HINT } from "./Highlight";
import { ACTION_LABELS, HIGHLIGHT_ACTIONS, isHighlightAction } from "./actions";
import { slideInside } from "./box";

const BOX = { x: 0.5, y: 0.25, width: 0.1, height: 0.05 };

const HIGHLIGHT = "Press this. Press to hide the highlight for ten seconds.";

describe("Highlight", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows its label above the element it points at", () => {
    renderWithMantine(<Highlight box={BOX} label="Press this" />);

    expect(screen.getByText("Press this")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: HIGHLIGHT })).toHaveStyle({
      left: "calc(50% + -8px)",
      top: "calc(25% + -8px)",
    });
  });

  it("puts the label on a white patch only when asked", () => {
    const { unmount } = renderWithMantine(<Highlight box={BOX} label="Press this" />);

    expect(screen.getByText("Press this").className).not.toMatch(/onWhite/);
    unmount();

    renderWithMantine(<Highlight box={BOX} label="Press this" onWhite />);

    expect(screen.getByText("Press this").className).toMatch(/onWhite/);
  });

  it("says on hover that a click hides it", async () => {
    renderWithMantine(<Highlight box={BOX} label="Press this" />);

    fireEvent.mouseEnter(screen.getByRole("button", { name: HIGHLIGHT }));

    expect(await screen.findByText(HIDE_HINT)).toBeInTheDocument();
  });

  it("hides for ten seconds when pressed, then comes back", () => {
    vi.useFakeTimers();
    renderWithMantine(<Highlight box={BOX} label="Press this" />);

    fireEvent.click(screen.getByRole("button", { name: HIGHLIGHT }));

    expect(screen.queryByRole("button", { name: HIGHLIGHT })).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(HIDE_FOR_MS - 1);
    });

    expect(screen.queryByRole("button", { name: HIGHLIGHT })).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(screen.getByRole("button", { name: HIGHLIGHT })).toBeInTheDocument();
  });
});

describe("Highlight's actions", () => {
  it.each(HIGHLIGHT_ACTIONS)("labels the %s action with its fixed words", (action) => {
    renderWithMantine(<Highlight box={BOX} action={action} />);

    const words = ACTION_LABELS[action];

    expect(screen.getByText(words)).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: `${words}. Press to hide the highlight for ten seconds.`,
      }),
    ).toBeInTheDocument();
  });

  it("gives each action different words", () => {
    const words = HIGHLIGHT_ACTIONS.map((action) => ACTION_LABELS[action]);

    expect(new Set(words).size).toBe(HIGHLIGHT_ACTIONS.length);
    expect(words).toEqual(["Read this", "Press this", "Type here", "Choose one"]);
  });

  it("shows the action's words in place of a free label", () => {
    renderWithMantine(<Highlight box={BOX} action="type" label="Open this" />);

    expect(screen.getByText("Type here")).toBeInTheDocument();
    expect(screen.queryByText("Open this")).not.toBeInTheDocument();
  });

  it("names an empty label as a plain highlight, not an empty one", () => {
    renderWithMantine(<Highlight box={BOX} label="" />);

    expect(
      screen.getByRole("button", {
        name: "Highlighted. Press to hide the highlight for ten seconds.",
      }),
    ).toBeInTheDocument();
  });

  it("knows the four actions and nothing else", () => {
    expect(HIGHLIGHT_ACTIONS.every(isHighlightAction)).toBe(true);
    expect(isHighlightAction("open")).toBe(false);
    expect(isHighlightAction(undefined)).toBe(false);
  });
});

describe("slideInside", () => {
  it("leaves a label that fits where it is, centred on the card", () => {
    expect(slideInside(500, 200, 1280)).toBe(0);
  });

  it("slides a label in from the left edge of the picture", () => {
    expect(slideInside(50, 200, 1280)).toBe(50);
  });

  it("slides a label in from the right edge of the picture", () => {
    expect(slideInside(1250, 200, 1280)).toBe(-70);
  });

  it("puts a label as wide as the picture at its left edge", () => {
    expect(slideInside(700, 1280, 1280)).toBe(-60);
  });
});
