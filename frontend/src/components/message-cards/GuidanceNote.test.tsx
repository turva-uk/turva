import fs from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";
import { List } from "@mantine/core";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { IconAlertTriangle } from "@/components/icons/appIcons";
import { renderWithMantine, renderWithRouter } from "@/test/test-utils";
import { statusColours, type StatusColourName } from "@/styles/semanticColours";
import GuidanceNote from "./GuidanceNote";

// The stripe is `BaseCard`'s, shared with every card that has one.
const css = fs.readFileSync(
  path.join(import.meta.dirname, "..", "base-card", "BaseCard.module.css"),
  "utf-8",
);

function renderNote(colour?: "warning" | "info") {
  return renderWithMantine(
    <GuidanceNote
      icon={<IconAlertTriangle />}
      colour={colour}
      title="Appointment is not professional verification"
      description="Check competence through your organisation's own governance."
    />,
  );
}

function styleOf(testId: string): string {
  return screen.getByTestId(testId).getAttribute("style") ?? "";
}

describe("GuidanceNote", () => {
  it("has no live role when given none, so standing guidance does not interrupt", () => {
    renderNote("warning");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByTestId("guidance-note")).not.toHaveAttribute("aria-label");
  });

  it("is an alert named by its title when given that role", () => {
    renderWithMantine(
      <GuidanceNote
        icon={<IconAlertTriangle />}
        colour="warning"
        title="Read-only draft"
        description="Editing is no longer available."
        role="alert"
      />,
    );

    expect(screen.getByRole("alert", { name: "Read-only draft" })).toHaveTextContent(
      "Editing is no longer available.",
    );
  });

  it("is a status named by its title when given that role", () => {
    renderWithMantine(
      <GuidanceNote
        icon={<IconAlertTriangle />}
        title="Saved in the background"
        role="status"
      />,
    );

    expect(screen.getByRole("status", { name: "Saved in the background" })).toBeInTheDocument();
  });

  it("shows its title and description", () => {
    renderNote("warning");

    expect(
      screen.getByText("Appointment is not professional verification"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Check competence through your organisation's own governance."),
    ).toBeInTheDocument();
  });

  it("shows its title alone when it has no description", () => {
    renderWithMantine(
      <GuidanceNote
        icon={<IconAlertTriangle />}
        colour="warning"
        title="Do not enter patient data"
      />,
    );

    const note = screen.getByTestId("guidance-note");
    expect(note).toHaveTextContent(/^Do not enter patient data$/);
  });

  it("shows a list given as its description as a list, not inside a line of text", () => {
    renderWithMantine(
      <GuidanceNote
        icon={<IconAlertTriangle />}
        title="Before you record it"
        description={
          <List>
            <List.Item>Check each row.</List.Item>
            <List.Item>Check each column.</List.Item>
          </List>
        }
      />,
    );

    const list = screen.getByRole("list");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    // A list cannot sit inside the inline text a plain description uses
    expect(list.closest("span")).toBeNull();
  });

  it("is a plain card, not filled with colour as a StateMessage is", () => {
    renderNote("warning");

    const style = styleOf("guidance-note");

    // The card's ordinary surface, never the status colour's fill.
    expect(style).toContain("background-color: var(--card-bg, var(--mantine-color-body))");
    expect(style).not.toContain(`background-color: ${statusColours.warning.bg}`);
  });

  it("draws a stripe down its left edge", () => {
    renderNote("warning");

    expect(screen.getByTestId("guidance-note")).toHaveAttribute("data-stripe", "warning");
    expect(css).toMatch(/\.card\[data-stripe\]::before\s*{[^}]*inset-inline-start:\s*0;/);
    expect(css).toMatch(
      /\.card\[data-stripe\]::before\s*{[^}]*background-color:\s*var\(--base-card-stripe\);/,
    );
  });

  // Every status fill, `bg`, is below the 3:1 a graphic needs on the dark
  // card. The stripe and the icon are drawn on the card, so they take `fg`,
  // which changes with the colour scheme.
  it.each(Object.keys(statusColours) as StatusColourName[])(
    "draws the %s stripe and icon in the status word colour, never the fill",
    (colour) => {
      renderWithMantine(
        <GuidanceNote
          icon={<IconAlertTriangle />}
          colour={colour}
          title="Do not enter patient data"
        />,
      );

      const { fg, bg } = statusColours[colour];

      expect(styleOf("guidance-note")).toContain(`--base-card-stripe: ${fg}`);
      expect(styleOf("guidance-note-icon")).toContain(`color: ${fg}`);
      expect(styleOf("guidance-note")).not.toContain(`--base-card-stripe: ${bg}`);
      expect(styleOf("guidance-note-icon")).not.toContain(`color: ${bg}`);
    },
  );

  it("uses the info colour when none is given", () => {
    renderNote();

    expect(styleOf("guidance-note")).toContain(`--base-card-stripe: ${statusColours.info.fg}`);
  });

  it("hides its icon from screen readers, as the title says what it means", () => {
    renderNote("warning");

    expect(screen.getByTestId("guidance-note-icon")).toHaveAttribute("aria-hidden", "true");
  });

  it("offers no button without an action", () => {
    renderNote("warning");

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers an action as a link styled as an outline button", () => {
    renderWithRouter(
      <GuidanceNote
        icon={<IconAlertTriangle />}
        title="Recorded in your name: Dr Anita Patel"
        description="Check your profile and CSO declaration are right."
        action={{ label: "Check your profile", to: "/settings/profile" }}
      />,
    );

    const link = screen.getByRole("link", { name: "Check your profile" });

    expect(link).toHaveAttribute("href", "/settings/profile");
    expect(link).toHaveAttribute("data-variant", "outline");
    expect(screen.getByTestId("guidance-note")).toContainElement(link);
  });

  it("offers actions run on the page as buttons, side by side", async () => {
    const unlock = vi.fn();
    const remove = vi.fn();

    renderWithMantine(
      <GuidanceNote
        icon={<IconAlertTriangle />}
        title="This part is locked"
        description="It is kept exactly as it is."
        action={[
          { label: "Unlock to edit", onClick: unlock },
          { label: "Delete this part", onClick: remove },
        ]}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));

    expect(unlock).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete this part" })).toHaveAttribute(
      "data-variant",
      "outline",
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  // jsdom lays nothing out, so this reads the rule. `break-word` cannot
  // split a word inside a flex box, which the button is: one long word
  // pushed the button past the side of a phone's screen.
  it("splits a word too long for the action's button, rather than letting it run out", () => {
    const noteCss = fs.readFileSync(
      path.join(import.meta.dirname, "GuidanceNote.module.css"),
      "utf-8",
    );
    const label = /\.actionLabel \{([^}]*)\}/.exec(noteCss)?.[1] ?? "";

    expect(label).toContain("overflow-wrap: anywhere");
  });
});
