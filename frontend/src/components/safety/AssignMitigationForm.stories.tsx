/**
 * AssignMitigationForm Storybook Stories
 *
 * The members working on a mitigation, and a CSO's way to give it to
 * another member of the organisation (ADR 0015).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { expect, fn, userEvent, within } from "storybook/test";
import AssignMitigationForm from "./AssignMitigationForm";
import {
  FLAGGING_MITIGATION,
  SAMPLE_FORMER_MEMBER,
  SAMPLE_MEMBER_CHOICES,
  SAMPLE_MITIGATION_MEMBERS,
} from "@/test/safetyFile";

const meta: Meta<typeof AssignMitigationForm> = {
  title: "Safety/Assign mitigation form",
  component: AssignMitigationForm,
  parameters: { layout: "padded" },
  args: {
    mitigation: FLAGGING_MITIGATION,
    members: SAMPLE_MITIGATION_MEMBERS,
    choices: SAMPLE_MEMBER_CHOICES,
    canGive: true,
    onGive: fn(),
    onTakeBack: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof AssignMitigationForm>;

export const Default: Story = {};

export const NobodyYet: Story = { args: { members: [] } };

export const SeveralMembers: Story = {
  args: { members: [...SAMPLE_MITIGATION_MEMBERS, SAMPLE_FORMER_MEMBER] },
};

export const ReadOnly: Story = {
  args: { canGive: false, choices: [] },
};

export const Giving: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("combobox", { name: "Member" }));
    await userEvent.click(
      await body.findByRole("option", {
        name: "Priya Shah, priya.shah@riverbank.example.nhs.uk",
      }),
    );
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Reason" }),
      "Runs the daily report.",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Give mitigation" }));
    await expect(args.onGive).toHaveBeenCalledWith(
      SAMPLE_MEMBER_CHOICES[0]?.membership_id,
      "Runs the daily report.",
    );
  },
};

export const Saving: Story = { args: { saving: true } };
