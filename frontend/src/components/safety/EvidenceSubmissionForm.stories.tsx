/**
 * EvidenceSubmissionForm Storybook Stories
 *
 * A member's form for sending evidence on a mitigation delegated to them,
 * for a CSO on the file's team to verify or return (ADR 0018).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { expect, fn, userEvent, within } from "storybook/test";
import EvidenceSubmissionForm from "./EvidenceSubmissionForm";

const meta: Meta<typeof EvidenceSubmissionForm> = {
  title: "Safety/Evidence submission form",
  component: EvidenceSubmissionForm,
  parameters: { layout: "padded" },
  args: {
    onSubmit: fn(async () => ({
      state: "success" as const,
      message: { title: "Evidence sent" },
    })),
  },
};

export default meta;
type Story = StoryObj<typeof EvidenceSubmissionForm>;

export const Default: Story = {};

/** A statement and two references, sent: the references that are not blank go with it. */
export const Sending: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(/^Evidence/), "Flagging switched on 4 March.");
    await userEvent.type(canvas.getByLabelText("Reference 1"), "Change ticket CHG-1042");
    await userEvent.click(canvas.getByRole("button", { name: "Add a reference" }));
    await userEvent.type(canvas.getByLabelText("Reference 2"), "https://example.org/test");
    await userEvent.click(canvas.getByRole("button", { name: "Send evidence" }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      statement: "Flagging switched on 4 March.",
      references: ["Change ticket CHG-1042", "https://example.org/test"],
    });
  },
};

/** A failed send keeps the draft, and says why at the top, with a way to the latest version. */
export const NotSent: Story = {
  args: {
    onSubmit: fn(async () => ({
      state: "error" as const,
      message: {
        title: "Evidence not sent",
        description:
          "MIT-001 changed after you opened it. Open the latest version to see what changed.",
        action: { label: "Open latest version", href: "#" },
      },
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText(/^Evidence/), "Flagging switched on 4 March.");
    await userEvent.click(canvas.getByRole("button", { name: "Send evidence" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Evidence not sent");
    await expect(canvas.getByLabelText(/^Evidence/)).toHaveValue(
      "Flagging switched on 4 March.",
    );
  },
};

export const DarkMode: Story = {
  ...NotSent,
  globals: { colorScheme: "dark" },
};
