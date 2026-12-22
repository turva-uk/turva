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

/** Nothing went wrong, but nothing can be done yet. */
export const Info: Story = {
  args: {
    variant: "info",
    title: "Nobody to delegate to",
    description:
      "Nobody else in the organisation can be delegated this mitigation. An administrator can invite someone to join the organisation.",
  },
};

/** The title alone. */
export const TitleOnly: Story = {
  args: { description: undefined },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
