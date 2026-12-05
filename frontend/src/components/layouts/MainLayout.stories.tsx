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
