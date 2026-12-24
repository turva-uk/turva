/**
 * EvidenceSubmissionsTable Storybook Stories
 *
 * Every evidence submission on a mitigation, newest first (ADR 0018).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { expect, fn, userEvent, within } from "storybook/test";
import EvidenceSubmissionsTable from "./EvidenceSubmissionsTable";
import {
  SAMPLE_REPLACED_SUBMISSION,
  SAMPLE_RETURNED_SUBMISSION,
  SAMPLE_VERIFIED_SUBMISSION,
  SAMPLE_WAITING_SUBMISSION,
} from "@/test/safetyFile";

const meta: Meta<typeof EvidenceSubmissionsTable> = {
  title: "Safety/Evidence submissions table",
  component: EvidenceSubmissionsTable,
  parameters: { layout: "padded" },
  args: {
    mitigationId: "MIT-001",
    submissions: [
      SAMPLE_VERIFIED_SUBMISSION,
      SAMPLE_WAITING_SUBMISSION,
      SAMPLE_REPLACED_SUBMISSION,
      SAMPLE_RETURNED_SUBMISSION,
    ],
  },
};

export default meta;
type Story = StoryObj<typeof EvidenceSubmissionsTable>;

export const Default: Story = {};

/** Nothing sent yet. */
export const Empty: Story = { args: { submissions: [] } };

/** A waiting submission whose sender has since lost access: a CSO may still decide it. */
export const SenderLostAccess: Story = {
  args: { submissions: [{ ...SAMPLE_WAITING_SUBMISSION, sender_has_access: false }] },
};

/** Opening a row shows the submission in full, with references as plain text. */
export const Opened: Story = {
  args: { submissions: [SAMPLE_RETURNED_SUBMISSION, SAMPLE_WAITING_SUBMISSION] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const [first] = canvas.getAllByRole("button", { name: SAMPLE_WAITING_SUBMISSION.name });
    if (first) await userEvent.click(first);
    await expect(await body.findByRole("dialog")).toBeInTheDocument();
  },
};

/** A CSO on the team: the waiting submission has Verify and Return in its menu. */
export const ForACso: Story = {
  args: {
    submissions: [
      { ...SAMPLE_WAITING_SUBMISSION, can_decide: true },
      SAMPLE_RETURNED_SUBMISSION,
    ],
    onVerify: fn(async () => null),
    onReturn: fn(async () => ({ state: "success" as const, message: { title: "Returned" } })),
  },
};

/** Verify asks first, saying what it records and that Turva has not checked the control. */
export const Verifying: Story = {
  ...ForACso,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      canvas.getByRole("button", {
        name: `Actions for ${SAMPLE_WAITING_SUBMISSION.name}'s evidence`,
      }),
    );
    await userEvent.click(await body.findByRole("menuitem", { name: "Verify" }));
    await expect(
      await body.findByRole("dialog", { name: "Verify the evidence for MIT-001?" }),
    ).toBeInTheDocument();
  },
};

/** Return asks for a reason, which the member sees. */
export const Returning: Story = {
  ...ForACso,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      canvas.getByRole("button", {
        name: `Actions for ${SAMPLE_WAITING_SUBMISSION.name}'s evidence`,
      }),
    );
    await userEvent.click(await body.findByRole("menuitem", { name: "Return" }));
    await expect(
      await body.findByRole("dialog", { name: "Return the evidence for MIT-001" }),
    ).toBeInTheDocument();
  },
};

export const DarkMode: Story = {
  ...Default,
  globals: { colorScheme: "dark" },
};
