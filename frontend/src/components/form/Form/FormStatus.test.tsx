/**
 * FormStatus Tests
 *
 * The card's layout on a narrow phone: the icon goes above the title, so
 * the title has the card's width and keeps each word whole. Its messages,
 * focus and announcements are tested through `Form` and `useProblemsStatus`.
 */

import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";

import { renderWithMantine } from "@/test/test-utils";
import FormStatus from "./FormStatus";

function phone() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

/** The row, or column, holding the icon and the words. */
function iconAndWords(): HTMLElement {
  const heading = screen.getByRole("heading", { name: "Please check the highlighted fields" });
  const layout = heading.parentElement?.parentElement;
  if (!layout) throw new Error("The heading is not in the card's layout");

  return layout;
}

function card() {
  renderWithMantine(
    <FormStatus
      variant="validation_error"
      title="Please check the highlighted fields"
      description="1 field needs attention."
      onDismiss={vi.fn()}
    />,
  );
}

describe("FormStatus", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("puts the icon beside the title on a wide screen", () => {
    card();

    expect(iconAndWords()).toHaveStyle({ flexDirection: "row" });
  });

  it("puts the icon above the title on a narrow phone, so the title keeps its words whole", () => {
    phone();
    card();

    expect(iconAndWords()).toHaveStyle({ flexDirection: "column" });
    // The dismiss button stays beside the words, at the top right.
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  });

  // jsdom lays nothing out, so this reads the rules. The action is a link,
  // which does not centre its words as a <button> does, so without them
  // one line sits at the top of the grown button.
  it("keeps one line of the action's words in the middle of its button", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "FormStatus.module.css"),
      "utf8",
    );
    const action = /\.action \{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(action).toContain("display: inline-flex");
    expect(action).toContain("align-items: center");
    expect(action).toContain("justify-content: center");
  });
});
