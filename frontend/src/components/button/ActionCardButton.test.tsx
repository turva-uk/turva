/**
 * ActionCardButton Component Tests
 *
 * Tests for the ActionCardButton component covering:
 * - Rendering with label
 * - Link vs onClick behaviour
 * - Disabled state
 */

import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine, renderWithRouter } from "@/test/test-utils";
import ActionCardButton from "./ActionCardButton";
import classes from "./ActionCardButton.module.css";

describe("ActionCardButton", () => {
  describe("Rendering", () => {
    it("renders with label text", () => {
      renderWithRouter(<ActionCardButton label="View details" />);
      expect(screen.getByRole("link", { name: /view details/i })).toBeInTheDocument();
    });

    it("renders as a link when url is provided", () => {
      renderWithRouter(
        <ActionCardButton label="View details" url="/safety-files/discharge-summary" />,
      );
      const link = screen.getByRole("link", { name: /view details/i });
      expect(link).toHaveAttribute("href", "/safety-files/discharge-summary");
    });

    it("is red when destructive, for an action that takes something away", () => {
      renderWithMantine(
        <ActionCardButton label="Deactivate site" onClick={() => {}} destructive />,
      );

      expect(
        screen.getByRole("button", { name: "Deactivate site" }).getAttribute("style"),
      ).toContain("var(--alert-color)");
    });

    it("is not red unless destructive", () => {
      renderWithMantine(<ActionCardButton label="View details" onClick={() => {}} />);

      expect(
        screen.getByRole("button", { name: "View details" }).getAttribute("style") ?? "",
      ).not.toContain("var(--alert-color)");
    });

    it("renders as a button when onClick is provided", () => {
      const handleClick = vi.fn();
      renderWithMantine(<ActionCardButton label="Create record" onClick={handleClick} />);
      expect(screen.getByRole("button", { name: /create record/i })).toBeInTheDocument();
    });
  });

  describe("Interactions", () => {
    it("calls onClick when clicked", async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();
      renderWithMantine(<ActionCardButton label="Create record" onClick={handleClick} />);

      await user.click(screen.getByRole("button"));
      expect(handleClick).toHaveBeenCalledTimes(1);
    });

    it("does not call onClick when disabled", async () => {
      const user = userEvent.setup();
      const handleClick = vi.fn();
      renderWithMantine(
        <ActionCardButton label="Create record" onClick={handleClick} disabled />,
      );

      const button = screen.getByRole("button");
      await user.click(button);
      expect(handleClick).not.toHaveBeenCalled();
    });
  });

  describe("States", () => {
    it("renders disabled button when disabled with url", () => {
      renderWithRouter(<ActionCardButton label="View details" url="/example" disabled />);
      const button = screen.getByRole("button", { name: /view details/i });
      expect(button).toBeDisabled();
    });

    it("renders with light variant styling", () => {
      renderWithRouter(<ActionCardButton label="View details" />);
      const link = screen.getByRole("link", { name: /view details/i });
      expect(link.className).toContain("mantine");
    });
  });

  // jsdom lays nothing out, so this reads the rules. The story with a long
  // label in a narrow card checks that it fits, in a real browser.
  it("wraps a long label and grows to fit it, rather than cutting it off", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "ActionCardButton.module.css"),
      "utf8",
    );
    const root = /\.root \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const label = /\.label \{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(root).toContain("height: auto");
    expect(root).toContain("min-height: var(--button-height)");
    expect(label).toContain("white-space: normal");
    expect(label).toContain("overflow: visible");
  });

  // jsdom lays nothing out, so this reads the rules. A link does not
  // centre its words as a <button> does, so without them one line sits at
  // the top of a button grown to its minimum height.
  it("keeps one line of words in the middle of the button", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "ActionCardButton.module.css"),
      "utf8",
    );
    const root = /\.root \{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(root).toContain("display: flex");
    expect(root).toContain("align-items: center");
    expect(root).toContain("justify-content: center");
  });

  // `break-word` cannot split a word inside a flex box, which Mantine's
  // button is: one long word ran out of the side of a narrow card.
  it("splits a word too long for the button, rather than letting it run out", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "ActionCardButton.module.css"),
      "utf8",
    );
    const label = /\.label \{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(label).toContain("overflow-wrap: anywhere");
  });

  it.each([
    ["a click handler", { onClick: vi.fn() }],
    ["a link", { url: "/somewhere" }],
    ["disabled", { disabled: true }],
  ])("takes the wrapping rules with %s", (_how, props) => {
    renderWithRouter(
      <ActionCardButton label="Record a mitigation for this hazard" {...props} />,
    );

    const label = screen.getByText("Record a mitigation for this hazard");
    const { root: rootClass, label: labelClass } = classes;
    if (!rootClass || !labelClass) throw new Error("No root or label class in the stylesheet");

    expect(label).toHaveClass(labelClass);
    expect(label.closest(".mantine-Button-root")).toHaveClass(rootClass);
  });
});
