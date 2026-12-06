import type { Meta, StoryObj } from "@storybook/react-vite";
import StatusLine from "./StatusLine";

const meta: Meta<typeof StatusLine> = {
  title: "Message cards/Status line",
  component: StatusLine,
  args: {
    variant: "success",
    title: "Email address confirmed",
    description: "You can now open and create safety files.",
  },
};

export default meta;
type Story = StoryObj<typeof StatusLine>;

/** It went well. */
export const Success: Story = {};

/** It needs attention. */
export const Warning: Story = {
  args: {
    variant: "warning",
    title: "Account created, but email delivery failed",
    description: "Wait ten minutes, then request another confirmation email.",
  },
};

/** The title alone. */
export const TitleOnly: Story = {
  args: { description: undefined },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
