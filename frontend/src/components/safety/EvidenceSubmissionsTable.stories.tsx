/**
 * EvidenceSubmissionsTable Storybook Stories
 *
 * Every evidence submission on a mitigation, newest first (ADR 0018).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { expect, userEvent, within } from "storybook/test";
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

export const DarkMode: Story = {
  ...Default,
  globals: { colorScheme: "dark" },
};
