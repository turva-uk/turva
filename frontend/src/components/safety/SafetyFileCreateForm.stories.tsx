/**
 * SafetyFileCreateForm Storybook Stories
 *
 * The form that creates a safety file, in one of the person's organisations
 * where they hold a current CSO appointment, with them as its accountable
 * CSO (ADR 0006, amended 22 December 2026).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { expect, fn, userEvent, within } from "storybook/test";
import {
  SAMPLE_CREATION_ORGANISATIONS,
  SAMPLE_UNAPPOINTED_ORGANISATION,
} from "@/test/safetyFile";
import SafetyFileCreateForm from "./SafetyFileCreateForm";

const meta: Meta<typeof SafetyFileCreateForm> = {
  title: "Safety/Safety file create form",
  component: SafetyFileCreateForm,
  parameters: { layout: "padded" },
  args: {
    organisations: { data: SAMPLE_CREATION_ORGANISATIONS, loading: false, error: null },
    recordedName: "Dr Anita Patel",
    onSubmit: fn(async () => ({
      state: "success" as const,
      message: { title: "Safety file created" },
    })),
    onSuccess: fn(),
    onCancel: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof SafetyFileCreateForm>;

/** Nothing chosen: the choice of organisation is always deliberate. */
export const NothingChosen: Story = {};

/** An organisation chosen and the reason given, beside the note that the file is theirs. */
export const OrganisationChosen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.type(canvas.getByRole("textbox", { name: "System name" }), "BP@Home");
    await userEvent.click(canvas.getByRole("combobox", { name: "Organisation" }));
    await userEvent.click(
      await body.findByRole("option", { name: "Riverbank Health Federation" }),
    );
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Reason for this team decision" }),
      "The deploying organisation's lead CSO is accountable for this file.",
    );
    await expect(canvas.getByRole("combobox", { name: "Organisation" })).toHaveValue(
      "Riverbank Health Federation",
    );
  },
};

/** The organisations are still being read. */
export const Loading: Story = {
  args: { organisations: { data: null, loading: true, error: null } },
};

/** The organisations could not be read: the reason is beside the field. */
export const LoadFailed: Story = {
  args: {
    organisations: { data: null, loading: false, error: "The server did not answer." },
  },
};

/** The appointment ended after the page opened: nothing can be chosen, and the form says why. */
export const NoOrganisationToChoose: Story = {
  args: {
    organisations: {
      data: [SAMPLE_UNAPPOINTED_ORGANISATION],
      loading: false,
      error: null,
    },
  },
};
