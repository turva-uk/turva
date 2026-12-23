/**
 * MiniStateMessage Storybook Stories
 *
 * The small form of `StateMessage` for a welcome page's 40% form column,
 * shown at about that width.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Stack } from "@mantine/core";
import { expect, userEvent, within } from "storybook/test";
import { Form, SubmitButton } from "@/components/form/Form";
import MiniStateMessage from "./MiniStateMessage";

const meta: Meta<typeof MiniStateMessage> = {
  title: "Message cards/Mini state message",
  component: MiniStateMessage,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <Box maw={420}>
        <Story />
      </Box>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof MiniStateMessage>;

/** It went well, such as a password reset request, in place of the form. */
export const Success: Story = {
  args: {
    variant: "success",
    title: "Request sent",
    description:
      "If an account uses that address, Turva has sent a link to reset its password.",
  },
};

/** It needs attention, such as an account whose confirmation email did not send. */
export const Warning: Story = {
  args: {
    variant: "warning",
    title: "Account created, but email delivery failed",
    description:
      "Your account exists. Please wait ten minutes, then request another confirmation email.",
  },
};

/** It went wrong, such as an invitation link that cannot be used. */
export const Error: Story = {
  args: {
    variant: "error",
    title: "This invitation cannot be used",
    description:
      "This invitation is invalid, expired or no longer available. Ask whoever invited you to send a new invitation.",
  },
};

/** Inside a form: nothing until a send fails, then the form's reason, focused. */
export const FormFailure: Story = {
  render: () => (
    <Form<Record<string, never>>
      defaultValues={{}}
      onSubmit={async () => ({
        state: "error",
        message: {
          title: "Could not change your password",
          description: "This password reset link is invalid or has expired. Request a new one.",
        },
      })}
      submitLabel="Change password"
      submittingLabel="Changing…"
      blockNavigation={false}
    >
      <Stack>
        <MiniStateMessage retainsDraft />
        <SubmitButton />
      </Stack>
    </Form>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Change password" }));

    const alert = await canvas.findByRole("alert");

    await expect(alert).toHaveTextContent("Could not change your password");
    await expect(alert).toHaveTextContent("Your entries have not been cleared.");
    await expect(alert).toHaveFocus();
  },
};

export const SuccessDarkMode: Story = {
  ...Success,
  globals: { colorScheme: "dark" },
};

export const WarningDarkMode: Story = {
  ...Warning,
  globals: { colorScheme: "dark" },
};

export const ErrorDarkMode: Story = {
  ...Error,
  globals: { colorScheme: "dark" },
};

export const FormFailureDarkMode: Story = {
  ...FormFailure,
  globals: { colorScheme: "dark" },
};
