/**
 * Subheading Storybook Stories
 *
 * Demonstrates the Subheading component - an h3 for the parts inside a
 * section or card, below a `Heading`.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@mantine/core";
import BodyText from "./BodyText";
import Heading from "./Heading";
import Subheading from "./Subheading";

const meta = {
  title: "Foundations/Typography/Subheading",
  component: Subheading,
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof Subheading>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Default subheading text */
export const Default: Story = {
  args: {
    children: "The supplier's scores",
  },
};

/** Beneath a Heading, as the parts of one card are */
export const UnderAHeading: Story = {
  args: { children: "The supplier's scores" },
  render: (args) => (
    <Stack gap="sm">
      <Heading>C-001: H-01 Wrong patient record displayed</Heading>
      <Subheading>{args.children}</Subheading>
      <BodyText>For comparison only.</BodyText>
    </Stack>
  ),
};

export const DarkMode: Story = {
  ...UnderAHeading,
  globals: { colorScheme: "dark" },
};
