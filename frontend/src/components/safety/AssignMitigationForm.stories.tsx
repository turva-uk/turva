/**
 * AssignMitigationForm Storybook Stories
 *
 * A mitigation's Delegation section: the people working on it, and a
 * CSO's way to delegate it to another member of the organisation and take
 * it back (ADR 0015).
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
    onGive: fn(async () => ({
      state: "success" as const,
      message: {
        title: "Delegated",
        description: "Priya Shah can now read MIT-001, and nothing else in this safety file.",
      },
    })),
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

export const Delegating: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Delegate to a member" }));
    const dialog = within(await body.findByRole("dialog", { name: "Delegate MIT-001" }));
    await userEvent.click(dialog.getByRole("combobox", { name: "Member" }));
    await userEvent.click(
      await body.findByRole("option", {
        name: "Priya Shah, priya.shah@riverbank.example.nhs.uk",
      }),
    );
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Delegation ask" }),
      "Runs the daily report.",
    );
    await expect(args.onGive).not.toHaveBeenCalled();
  },
};

export const Saving: Story = { args: { saving: true } };
