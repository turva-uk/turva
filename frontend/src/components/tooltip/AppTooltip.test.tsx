import fs from "node:fs";
import path from "node:path";
import { DEFAULT_THEME } from "@mantine/core";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import { DARK_SURFACES, primaryScale } from "@/theme";
import AppTooltip from "./AppTooltip";

const media = vi.hoisted(() => ({ isMobile: false }));
vi.mock("@mantine/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@mantine/hooks")>();
  return { ...actual, useMediaQuery: () => media.isMobile };
});
beforeEach(() => {
  media.isMobile = false;
});

describe("AppTooltip", () => {
  it.each([false, true])(
    "opens for keyboard focus and dismisses with Escape (mobile=%s)",
    async (isMobile) => {
      media.isMobile = isMobile;
      renderWithMantine(
        <AppTooltip label="Review guidance" openDelay={0}>
          <button type="button">Review target</button>
        </AppTooltip>,
      );
      const user = userEvent.setup();
      await user.tab();
      const tooltip = await screen.findByRole("tooltip");
      expect(tooltip).toBeVisible();
      expect(screen.getByRole("button", { name: "Review target" })).toHaveAttribute(
        "aria-describedby",
        tooltip.id,
      );
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());
    },
  );

  it("keeps the child's click handler while stopping a mobile tap reaching its parent", async () => {
    media.isMobile = true;
    const onParent = vi.fn();
    const onChild = vi.fn();
    renderWithMantine(
      <div onClick={onParent}>
        <AppTooltip label="Review guidance" openDelay={0}>
          <button type="button" onClick={onChild}>
            Review target
          </button>
        </AppTooltip>
      </div>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Review target" }));
    expect(onChild).toHaveBeenCalledOnce();
    expect(onParent).not.toHaveBeenCalled();
  });

  it("renders children", () => {
    renderWithMantine(
      <AppTooltip label="Hello">
        <button>Target</button>
      </AppTooltip>,
    );
    expect(screen.getByRole("button", { name: "Target" })).toBeInTheDocument();
  });

  it("shows tooltip on hover", async () => {
    const user = userEvent.setup();
    renderWithMantine(
      <AppTooltip label="Dr Smith" openDelay={0}>
        <button>Hover me</button>
      </AppTooltip>,
    );

    await user.hover(screen.getByRole("button", { name: "Hover me" }));
    expect(await screen.findByText("Dr Smith")).toBeInTheDocument();
  });

  it("hides tooltip when not hovering", () => {
    renderWithMantine(
      <AppTooltip label="Hidden text">
        <button>Target</button>
      </AppTooltip>,
    );
    expect(screen.queryByText("Hidden text")).not.toBeInTheDocument();
  });

  it("still opens when asked to sit below the target", async () => {
    // jsdom does no layout, so where it lands cannot be checked here;
    // the Below story shows it. This pins that the prop is accepted.
    const user = userEvent.setup();
    renderWithMantine(
      <AppTooltip label="Below" openDelay={0} position="bottom">
        <button type="button">Bottom</button>
      </AppTooltip>,
    );
    await user.hover(screen.getByRole("button", { name: "Bottom" }));
    expect(await screen.findByText("Below")).toBeInTheDocument();
  });
});

describe("AppTooltip's surface", () => {
  const css = fs.readFileSync(path.join(__dirname, "AppTooltip.module.css"), "utf8");

  it("is the page's own colour with a line and a shadow, as a drop-down is", () => {
    expect(css).toMatch(/--tooltip-bg:\s*var\(--mantine-color-body\)/);
    expect(css).toMatch(/border:\s*0\.0625rem solid var\(--app-tooltip-border\)/);
    expect(css).toMatch(/box-shadow:\s*var\(--mantine-shadow-md\)/);
  });

  it("never matches a striped or hovered table row, in either scheme", () => {
    // DataTable's rows: Mantine's light stripe and hover, and its own
    // purples in dark mode. A hint the colour of its row vanished into it.
    const lightBody = DEFAULT_THEME.white;
    const darkBody = DARK_SURFACES.body;
    const lightRows = [DEFAULT_THEME.colors.gray[0], DEFAULT_THEME.colors.gray[1]];
    const darkRows = [primaryScale[9], primaryScale[8]];

    for (const row of lightRows) expect(row.toLowerCase()).not.toBe(lightBody.toLowerCase());
    for (const row of darkRows) expect(row.toLowerCase()).not.toBe(darkBody.toLowerCase());
  });

  it("draws its line in a mid purple in dark mode, where the input border is near black", () => {
    expect(css).toMatch(
      /\[data-mantine-color-scheme="dark"\] \.tooltip \{\s*--app-tooltip-border: var\(--mantine-color-primary-6\);/,
    );
  });
});
