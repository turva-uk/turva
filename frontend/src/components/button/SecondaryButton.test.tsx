import fs from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithMantine } from "@/test/test-utils";
import SecondaryButton from "./SecondaryButton";

describe("SecondaryButton", () => {
  it("is an outline button at the filled buttons' size", () => {
    renderWithMantine(<SecondaryButton onClick={() => undefined}>Check again</SecondaryButton>);

    const button = screen.getByRole("button", { name: "Check again" });

    expect(button).toHaveAttribute("data-variant", "outline");
    expect(button).toHaveAttribute("data-size", "md");
    expect(button).toHaveAttribute("type", "button");
  });

  it("takes a fuller name for a screen reader, and still shows its words", () => {
    renderWithMantine(
      <SecondaryButton
        onClick={() => undefined}
        aria-label="Revoke invitation to a.patel@example.org"
      >
        Revoke
      </SecondaryButton>,
    );

    const button = screen.getByRole("button", {
      name: "Revoke invitation to a.patel@example.org",
    });

    expect(button).toHaveTextContent(/^Revoke$/);
  });

  it("tells a screen reader it is busy while what it started is under way, and keeps its words", async () => {
    const onClick = vi.fn();
    renderWithMantine(
      <SecondaryButton onClick={onClick} disabled busy>
        Signing out…
      </SecondaryButton>,
    );

    const button = screen.getByRole("button", { name: "Signing out…" });
    await userEvent.click(button);

    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("says nothing about being busy otherwise", () => {
    renderWithMantine(<SecondaryButton onClick={() => undefined}>Sign out</SecondaryButton>);

    expect(screen.getByRole("button", { name: "Sign out" })).not.toHaveAttribute("aria-busy");
  });

  it("calls onClick when pressed", async () => {
    const onClick = vi.fn();
    renderWithMantine(<SecondaryButton onClick={onClick}>Check again</SecondaryButton>);

    await userEvent.setup().click(screen.getByRole("button", { name: "Check again" }));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it("says it is unavailable while disabled, and ignores presses", async () => {
    const onClick = vi.fn();
    renderWithMantine(
      <SecondaryButton onClick={onClick} disabled>
        Cancel
      </SecondaryButton>,
    );

    const button = screen.getByRole("button", { name: "Cancel" });
    await userEvent.setup().click(button);

    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("ignores presses while what it started is under way", async () => {
    const onClick = vi.fn();
    renderWithMantine(
      <SecondaryButton onClick={onClick} loading>
        Download
      </SecondaryButton>,
    );

    const button = screen.getByRole("button", { name: "Download" });
    await userEvent.setup().click(button);

    expect(button).toHaveAttribute("data-loading");
    expect(onClick).not.toHaveBeenCalled();
  });

  // jsdom lays nothing out, so this reads the rules. The story with long
  // words in a narrow space checks that they fit, in a real browser.
  it("wraps its words and grows to fit them, keeping its usual height for one line", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "SecondaryButton.module.css"),
      "utf8",
    );
    const root = /\.root \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const label = /\.label \{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(root).toContain("height: auto");
    expect(root).toContain("min-height: var(--button-height)");
    expect(label).toContain("white-space: normal");
    expect(label).toContain("overflow: visible");
  });

  // Mantine's outline style draws the words in the brand purple, shade 6,
  // which the theme keeps for fills. The words match the page's text.
  it("draws its words in the page's text colour, keeping the purple outline", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "SecondaryButton.module.css"),
      "utf8",
    );
    const label = /\.label \{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(label).toContain("color: var(--mantine-color-text)");
    expect(css).not.toMatch(/border-color|--button-bd/);
  });

  // jsdom lays nothing out, so this reads the rule. `break-word` cannot
  // split a word inside a flex box, which Mantine's button is: one long
  // word ran out of the side of the button.
  it("splits a word too long for the button, rather than letting it run out", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "SecondaryButton.module.css"),
      "utf8",
    );
    const label = /\.label \{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(label).toContain("overflow-wrap: anywhere");
  });
});
