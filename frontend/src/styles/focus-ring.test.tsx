/**
 * focus-ring.css draws the focus ring through Mantine's static class
 * names, such as `.mantine-Input-input`. jsdom cannot apply :focus-visible
 * or draw an outline, so these tests guard the other half: that every
 * shared field still carries the class the rule selects, and that the
 * rule is still there. If Mantine renamed a class, the rule would silently
 * match nothing and these would fail.
 */

import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  DateField,
  MultiSelectField,
  PasswordField,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/form";
import { FormStatus } from "@/components/form/Form";
import { IconAlertTriangle } from "@/components/icons/appIcons";
import MarkdownEditor from "@/components/markdown-editor";
import { opened } from "@/components/markdown-editor/sampleDocument";
import { MESSAGE_CARD_FOCUS, PageStateMessage } from "@/components/page-message";
import { PageHeader } from "@/components/typography";
import { renderWithMantine, renderWithRouter } from "@/test/test-utils";

const options = ["One", "Two"];

const RING = "outline: 2px solid var(--focus-ring-colour);";

describe("focus-ring.css", () => {
  it("draws the same 2px ring as Mantine's buttons", () => {
    const css = readFileSync(resolve(__dirname, "focus-ring.css"), "utf8");

    expect(css).toContain(".mantine-Input-input:focus-visible,");
    expect(css).toContain(".mantine-Input-input:has(input:focus-visible),");
    expect(css).toContain(".mantine-RichTextEditor-root:has(.ProseMirror:focus-visible) {");
    expect(css).toContain(RING);
    expect(css).toContain("outline-offset: calc(0.125rem * var(--mantine-scale));");
  });

  it("uses primary shade 4 for the ring in dark mode, and Mantine's filled colour in light", () => {
    const css = readFileSync(resolve(__dirname, "focus-ring.css"), "utf8");

    expect(css).toMatch(
      /:root \{\s*--focus-ring-colour: var\(--mantine-primary-color-filled\);/,
    );
    expect(css).toMatch(
      /\[data-mantine-color-scheme="dark"\] \{\s*--focus-ring-colour: var\(--mantine-color-primary-4\);/,
    );
  });

  it("colours Mantine's own ring, on buttons, links, checkboxes and radios, the same way", () => {
    const css = readFileSync(resolve(__dirname, "focus-ring.css"), "utf8");

    expect(css).toMatch(
      /\.mantine-focus-auto:focus-visible,\s*\.mantine-focus-always:focus \{\s*outline-color: var\(--focus-ring-colour\);/,
    );
  });

  it("leaves no component drawing a ring in Mantine's filled colour, faint in dark mode", () => {
    const files = readdirSync(resolve(__dirname, ".."), {
      recursive: true,
      encoding: "utf8",
    }).filter((file) => file.endsWith(".css"));
    const faint = files.filter((file) =>
      /outline[^;]*var\(--mantine-primary-color-filled\)/.test(
        readFileSync(resolve(__dirname, "..", file), "utf8"),
      ),
    );

    expect(files.length).toBeGreaterThan(10);
    expect(faint).toEqual([]);
  });

  it("loads after Mantine's stylesheet in the app and in Storybook", () => {
    for (const file of ["../main.tsx", "../../.storybook/preview.tsx"]) {
      const source = readFileSync(resolve(__dirname, file), "utf8");
      const mantine = source.indexOf('import "@mantine/core/styles.css";');
      const ring = source.search(/import "[./a-z]*styles\/focus-ring\.css";/);

      expect(mantine, file).toBeGreaterThanOrEqual(0);
      expect(ring, file).toBeGreaterThan(mantine);
    }
  });

  it("draws the same ring round a message card that takes focus, following its corners", () => {
    const css = readFileSync(resolve(__dirname, "focus-ring.css"), "utf8");

    expect(css).toMatch(
      new RegExp(
        `\\.${MESSAGE_CARD_FOCUS}:focus-visible \\{\\s*${RING.replace(/[()]/g, "\\$&")}\\s*` +
          "outline-offset: calc\\(0\\.125rem \\* var\\(--mantine-scale\\)\\);\\s*" +
          "border-radius: var\\(--mantine-radius-md\\);",
      ),
    );
  });

  it("reaches a failed form's status card, which takes focus", () => {
    renderWithMantine(<FormStatus variant="error" title="Nothing saved" />);

    const card = screen.getByRole("alert");
    expect(card).toHaveFocus();
    expect(card).toHaveClass(MESSAGE_CARD_FOCUS);
  });

  it("reaches a state message under the page's title, which can take focus", async () => {
    renderWithRouter(
      <>
        <PageHeader title="Hazard" />
        <PageStateMessage
          icon={<IconAlertTriangle />}
          colour="warning"
          title="Linked mitigation unavailable"
          description="MIT-099 could not be read."
        />
      </>,
    );

    const card = await screen.findByTestId("page-state-message");
    expect(card).toHaveAttribute("tabindex", "-1");
    expect(card).toHaveClass(MESSAGE_CARD_FOCUS);
  });

  const boxes: [string, ReactElement][] = [
    ["TextField", <TextField key="t" label="Field" />],
    ["TextAreaField", <TextAreaField key="a" label="Field" />],
    ["SelectField", <SelectField key="s" label="Field" data={options} />],
    ["DateField", <DateField key="d" label="Field" />],
  ];

  it.each(boxes)("reaches the box of a %s", (_name, field) => {
    renderWithMantine(field);

    const box = screen.getByLabelText("Field", { selector: "input, textarea" });
    expect(box).toHaveClass("mantine-Input-input");
  });

  const wrapped: [string, ReactElement][] = [
    ["PasswordField", <PasswordField key="p" label="Field" />],
    ["MultiSelectField", <MultiSelectField key="m" label="Field" data={options} />],
  ];

  it.each(wrapped)("reaches the box round the input of a %s", (_name, field) => {
    renderWithMantine(field);

    const input = screen.getByLabelText("Field", { selector: "input" });
    expect(input.closest(".mantine-Input-input")).not.toBeNull();
  });

  it("reaches the Markdown editor round its writing area", () => {
    const { container } = renderWithMantine(
      <MarkdownEditor
        label="Notes"
        blocks={[opened(0, "Some text")]}
        onDraftChange={vi.fn()}
      />,
    );

    const writing = container.querySelector(".ProseMirror");
    expect(writing).not.toBeNull();
    expect(writing?.closest(".mantine-RichTextEditor-root")).not.toBeNull();
  });
});
