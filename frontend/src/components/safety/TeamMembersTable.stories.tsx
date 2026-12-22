/**
 * TeamMembersTable Storybook Stories
 *
 * The Clinical safety team page's mitigation members: one row per member,
 * with the mitigations they can read now, and a way to remove access to
 * one of them for a CSO on the team or an administrator (ADR 0016).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { expect, fn, userEvent, within } from "storybook/test";
import TeamMembersTable from "./TeamMembersTable";
import { SAMPLE_TEAM_MEMBERS } from "@/test/safetyFile";

const meta: Meta<typeof TeamMembersTable> = {
  title: "Safety/Team members table",
  component: TeamMembersTable,
  parameters: { layout: "padded" },
  args: {
    members: SAMPLE_TEAM_MEMBERS,
    canRemoveAccess: true,
    onRemoveAccess: fn(async () => undefined),
  },
};

export default meta;
type Story = StoryObj<typeof TeamMembersTable>;

/** Two mitigations, one who has left, and one with none now. */
export const Default: Story = {};

/** A reader who may not remove access, such as an ordinary member. */
export const ReadOnly: Story = { args: { canRemoveAccess: false } };

/** The confirmation, opened from the row's menu; nothing is sent until it is accepted. */
export const RemovingAccess: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Actions for Sam Rivers" }));
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Remove access to MIT-002" }),
    );
    await body.findByRole("dialog", { name: "Remove access to MIT-002?" });
    await expect(args.onRemoveAccess).not.toHaveBeenCalled();
  },
};

export const RemovalFailed: Story = {
  args: { error: "Somebody changed this safety file. Reload the page and try again." },
};
