/**
 * NewBadge Storybook Stories
 *
 * The badge on its own, and beside a mitigation's name as the inbox shows it.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { BodyTextInline } from "@/components/typography";
import NewBadge from "./NewBadge";

const meta: Meta<typeof NewBadge> = {
  title: "Badge/New badge",
  component: NewBadge,
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj<typeof NewBadge>;

/**
 * The badge on its own.
 */
export const Default: Story = {};

/**
 * After a mitigation's name, as a row of the inbox shows a delegation not
 * yet opened.
 */
export const BesideAName: Story = {
  render: () => (
    <BodyTextInline>
      <span>MIT-003: Fictional daily safety-netting</span> <NewBadge />
    </BodyTextInline>
  ),
};

/**
 * Loading state, a skeleton in place of the badge.
 */
export const Loading: Story = {
  args: { isLoading: true },
};
