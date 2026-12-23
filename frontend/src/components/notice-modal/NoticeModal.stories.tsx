/**
 * NoticeModal Component Stories
 *
 * A pop-up that only tells someone something: here, that a row's
 * mitigation is no longer theirs to open.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import NoticeModal from "./NoticeModal";

const meta = {
  title: "Modals/Notice modal",
  component: NoticeModal,
  parameters: { layout: "padded" },
  args: {
    opened: true,
    onClose: fn(),
    title: "MIT-001: Fictional daily safety-netting report",
    variant: "info",
    status: "You no longer have access",
    description:
      "This mitigation in Fictional demo file is no longer yours to open. The row stays in your inbox as a record.",
  },
} satisfies Meta<typeof NoticeModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Telling someone their access has ended. */
export const Default: Story = {};

/** The same in dark mode. */
export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
