import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@mantine/core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { BodyText, PageHeader } from "@/components/typography";
import MainLayout from "./MainLayout";

const meta: Meta<typeof MainLayout> = {
  title: "Layout/Main layout",
  component: MainLayout,
  parameters: { layout: "fullscreen", routerPath: "/safety-files" },
  args: {
    signedIn: true,
    onSignOut: fn(),
    children: (
      <Stack>
        <PageHeader title="Your safety files" />
        <BodyText>The page goes here, beside the side bar.</BodyText>
      </Stack>
    ),
  },
};

export default meta;

type Story = StoryObj<typeof MainLayout>;

/** Signed in: the ribbon, the side bar and the page. */
export const SignedIn: Story = {};

/** Signed out, as on the sign-in page: the ribbon and the page alone. */
export const SignedOut: Story = {
  args: { signedIn: false },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};

/** Where a ribbon button's icon is drawn: its outline, not the empty square around it. */
function outline(button: HTMLElement): DOMRect | undefined {
  return button.querySelector("svg path")?.getBoundingClientRect();
}

/** How thick a ribbon button's icon lines are drawn on screen, in pixels. */
function lineWeight(button: HTMLElement): number {
  const icon = button.querySelector("svg");
  const line = button.querySelector("svg path");
  if (!icon || !line) return 0;

  // Tabler draws in a 24-unit square, so a line's width scales with the icon.
  const scale = icon.getBoundingClientRect().width / 24;

  return parseFloat(getComputedStyle(line).strokeWidth) * scale;
}

/**
 * The keyboard and the envelope stand the same height in the ribbon, top
 * and bottom level, with lines of the same weight. The keyboard is a wide,
 * short drawing, so it is drawn larger to match, with thinner lines.
 */
export const RibbonIcons: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const keyboardButton = canvas.getByRole("button", { name: "Keyboard shortcuts" });
    const inboxButton = canvas.getByRole("button", { name: "Inbox" });

    await expect(lineWeight(inboxButton)).toBeGreaterThan(0);
    await expect(
      Math.abs(lineWeight(keyboardButton) - lineWeight(inboxButton)),
    ).toBeLessThanOrEqual(0.1);

    const keyboard = outline(keyboardButton);
    const inbox = outline(inboxButton);

    await expect(keyboard).toBeDefined();
    await expect(inbox).toBeDefined();
    if (!keyboard || !inbox) return;

    await expect(inbox.height).toBeGreaterThan(0);
    await expect(Math.abs(keyboard.height - inbox.height)).toBeLessThanOrEqual(1);
    await expect(Math.abs(keyboard.top - inbox.top)).toBeLessThanOrEqual(1);
  },
};

/** The modal is keyboard-operable, and closing it returns to the same page/control. */
export const KeyboardShortcuts: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByRole("button", { name: "Keyboard shortcuts" });
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const dialog = await body.findByRole("dialog", { name: "Keyboard shortcuts" });
    await waitFor(() => expect(within(dialog).getByText("Alt + Shift + M")).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    await userEvent.keyboard("{Alt>}{Shift>}k{/Shift}{/Alt}");
    await waitFor(() =>
      expect(body.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible(),
    );
  },
};
