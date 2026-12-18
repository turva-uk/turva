import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";

import SideNavLink from "./SideNavLink";

const meta: Meta<typeof SideNavLink> = {
  title: "Layout/Side navigation/Link",
  component: SideNavLink,
  parameters: { layout: "padded" },
  args: { to: "/safety-files", label: "Safety files", icon: "safety" },
  decorators: [
    (Story) => (
      <Box w="16rem">
        <Story />
      </Box>
    ),
  ],
};

export default meta;

type Story = StoryObj<typeof SideNavLink>;

/** Not the current page. */
export const Default: Story = {
  parameters: { routerPath: "/organisations" },
};

/** On a page beneath the link's address, so it is marked as current. */
export const Current: Story = {
  parameters: { routerPath: "/safety-files/demo-bp-at-home" },
};

/** Beneath another link, such as "Your profile" under "Settings": indented, with no icon. */
export const Nested: Story = {
  args: { to: "/settings/profile", label: "Your profile", icon: undefined, level: 1 },
  parameters: { routerPath: "/settings/profile" },
};

/** Beneath a sublink, such as "Clinical safety team" under a safety file: indented once more. */
export const NestedTwice: Story = {
  args: {
    to: "/safety-files/demo-bp-at-home/team",
    label: "Clinical safety team",
    icon: undefined,
    level: 2,
  },
  parameters: { routerPath: "/safety-files/demo-bp-at-home/team" },
};

/** Three deep, such as a hazard under its file's "Hazards": indented once more again. */
export const NestedThrice: Story = {
  args: {
    to: "/safety-files/demo-bp-at-home/hazards/HAZ-001",
    label: "HAZ-001",
    icon: undefined,
    level: 3,
  },
  parameters: { routerPath: "/safety-files/demo-bp-at-home/hazards/HAZ-001" },
};

/** Four deep, such as a supplier item under its document: indented once more again. */
export const NestedFourTimes: Story = {
  args: {
    to: "/safety-files/demo-bp-at-home/sources/SRC-001/extractions/EXT-001/U-001",
    label: "U-001",
    icon: undefined,
    level: 4,
  },
  parameters: {
    routerPath: "/safety-files/demo-bp-at-home/sources/SRC-001/extractions/EXT-001/U-001",
  },
};

export const DarkMode: Story = {
  parameters: { routerPath: "/safety-files" },
  globals: { colorScheme: "dark" },
};
