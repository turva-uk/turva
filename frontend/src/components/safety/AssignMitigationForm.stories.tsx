/**
 * AssignMitigationForm Storybook Stories
 *
 * A mitigation's Delegation section: every delegation of it, removed ones
 * included, and a CSO's way to delegate it to another member of the
 * organisation and remove access (ADRs 0015 and 0016).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { expect, fn, userEvent, within } from "storybook/test";
import AssignMitigationForm from "./AssignMitigationForm";
import {
  FLAGGING_MITIGATION,
  SAMPLE_DELEGATION,
  SAMPLE_LEFT_DELEGATION,
  SAMPLE_PROMOTED_DELEGATION,
  SAMPLE_MEMBER_CHOICES,
  SAMPLE_REMOVED_DELEGATION,
} from "@/test/safetyFile";

const meta: Meta<typeof AssignMitigationForm> = {
  title: "Safety/Assign mitigation form",
  component: AssignMitigationForm,
  parameters: { layout: "padded" },
  args: {
    mitigation: FLAGGING_MITIGATION,
    delegations: [SAMPLE_DELEGATION],
    choices: SAMPLE_MEMBER_CHOICES,
    canGive: true,
    onGive: fn(async () => ({
      state: "success" as const,
      message: {
        title: "Delegated",
        description: "Priya Shah can now read MIT-001, and nothing else in this safety file.",
      },
    })),
    onRemoveAccess: fn(async () => undefined),
  },
};

export default meta;
type Story = StoryObj<typeof AssignMitigationForm>;

export const Default: Story = {};

/** Never delegated: a CSO on the team is offered the first delegation as a card. */
export const NobodyYet: Story = { args: { delegations: [] } };

/** Never delegated, seen by someone who may not delegate: the empty table, with no card. */
export const NobodyYetReadOnly: Story = {
  args: { delegations: [], canGive: false, choices: [] },
};

/** Nobody else can be offered: the card's button says so in a pop-up, with no form. */
export const NobodyToOffer: Story = {
  args: { delegations: [], choices: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Delegate to a member" }));
    const dialog = within(await body.findByRole("dialog", { name: "Delegate MIT-001" }));
    await expect(dialog.getByRole("status")).toHaveTextContent("Nobody to delegate to");
    await expect(dialog.queryByRole("combobox", { name: "Member" })).toBeNull();
  },
};

/** Active, left the organisation, removed and promoted: who has or had access. */
export const SeveralMembers: Story = {
  args: {
    delegations: [
      SAMPLE_DELEGATION,
      SAMPLE_LEFT_DELEGATION,
      SAMPLE_REMOVED_DELEGATION,
      SAMPLE_PROMOTED_DELEGATION,
    ],
  },
};

export const ReadOnly: Story = {
  args: {
    canGive: false,
    choices: [],
    delegations: [SAMPLE_DELEGATION, SAMPLE_REMOVED_DELEGATION],
  },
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

/** The confirmation, opened from the row's menu; nothing is sent until it is accepted. */
export const RemovingAccess: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Actions for Sam Rivers" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Remove access" }));
    await body.findByRole("dialog", { name: "Remove access to MIT-001?" });
    await expect(args.onRemoveAccess).not.toHaveBeenCalled();
  },
};

export const RemovalFailed: Story = {
  args: { error: "Somebody changed this safety file. Reload it before removing access." },
};
