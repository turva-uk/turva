import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Group } from "@mantine/core";
import { expect, fn, within } from "storybook/test";

import SecondaryButton from "./SecondaryButton";

const meta: Meta<typeof SecondaryButton> = {
  title: "Buttons/Secondary button",
  component: SecondaryButton,
  parameters: { layout: "padded" },
  args: { onClick: fn(), children: "I have confirmed my email - check again" },
  decorators: [
    (Story) => (
      <Group justify="flex-end">
        <Story />
      </Group>
    ),
  ],
};

export default meta;

type Story = StoryObj<typeof SecondaryButton>;

/** The less important action, as on the email confirmation page. */
export const Default: Story = {};

/** Unavailable for now, such as while a save is under way. */
export const Disabled: Story = {
  args: { children: "Cancel", disabled: true },
};

/**
 * One of several on a list, such as each pending invitation's "Revoke". It
 * shows the short word, and a screen reader hears the fuller name, which
 * says which row it acts on.
 */
export const OnARow: Story = {
  args: { children: "Revoke", "aria-label": "Revoke invitation to a.patel@example.org" },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", {
      name: "Revoke invitation to a.patel@example.org",
    });

    await expect(button).toHaveTextContent(/^Revoke$/);
  },
};

/** Under way, such as while a PDF is prepared. */
export const Loading: Story = {
  args: { children: "Download draft safety file (PDF)", loading: true },
};

/**
 * Under way, keeping its own words, such as Sign out while signing out. A
 * screen reader hears that it is busy, and a press is ignored.
 */
export const Busy: Story = {
  args: { children: "Signing out…", busy: true, disabled: true },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "Signing out…" });

    await expect(button).toHaveAttribute("aria-busy", "true");
  },
};

/** In a narrow space, the words wrap and the button grows, so none are cut off. */
export const LongWordsInANarrowSpace: Story = {
  decorators: [
    (Story) => (
      <Box w="14rem">
        <Story />
      </Box>
    ),
  ],
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", {
      name: "I have confirmed my email - check again",
    });
    const label = button.querySelector(".mantine-Button-label");
    if (!label) throw new Error("The button has no label");

    const words = document.createRange();
    words.selectNodeContents(label);
    const text = words.getBoundingClientRect();
    const edge = button.getBoundingClientRect();

    // More than one line, all of it inside the button.
    await expect(
      new Set([...words.getClientRects()].map((line) => line.top)).size,
    ).toBeGreaterThan(1);
    await expect(text.left).toBeGreaterThanOrEqual(edge.left);
    await expect(text.right).toBeLessThanOrEqual(edge.right);
    await expect(text.top).toBeGreaterThanOrEqual(edge.top);
    await expect(text.bottom).toBeLessThanOrEqual(edge.bottom);
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
