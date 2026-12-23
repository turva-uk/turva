/**
 * WorkshopRecordForm Storybook Stories
 *
 * The pop-up form that records a clinical safety workshop: the day it was
 * held, and optionally the day the next is due by (ADR 0018). The save is
 * a stub, so nothing leaves the page.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import WorkshopRecordForm from "./WorkshopRecordForm";

const meta: Meta<typeof WorkshopRecordForm> = {
  title: "Safety/Workshop record form",
  component: WorkshopRecordForm,
  parameters: { layout: "padded" },
  args: {
    opened: true,
    today: "2026-12-23",
    onClose: fn(),
    onSubmit: fn(async () => ({
      state: "success" as const,
      message: { title: "Workshop recorded", description: "Held on 20 December 2026." },
    })),
  },
};

export default meta;
type Story = StoryObj<typeof WorkshopRecordForm>;

/** Nothing typed yet. */
export const Empty: Story = {};

/**
 * The day held moved to after the due date: the due date is refused beside
 * its field, and both dates stay as typed.
 */
export const DueDateRefused: Story = {
  play: async ({ args }) => {
    // The pop-up is drawn at the end of the page, outside the story's root.
    const canvas = within(document.body);
    const held = await canvas.findByLabelText(/Held on/);

    await userEvent.type(held, "20/12/2026");
    await userEvent.tab();
    await userEvent.type(canvas.getByLabelText(/Next workshop due by/), "21/12/2026");
    await userEvent.tab();
    await userEvent.clear(held);
    await userEvent.type(held, "22/12/2026");
    await userEvent.tab();
    await userEvent.click(canvas.getByRole("button", { name: "Record workshop" }));

    await expect(
      await canvas.findByText("The next workshop must be due after the day this one was held."),
    ).toBeVisible();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

/** Recorded: the pop-up says so, with the day held, and offers Close. */
export const Recorded: Story = {
  play: async ({ args }) => {
    const canvas = within(document.body);

    await userEvent.type(await canvas.findByLabelText(/Held on/), "20/12/2026");
    await userEvent.tab();
    await userEvent.click(canvas.getByRole("button", { name: "Record workshop" }));

    await expect(await canvas.findByText("Workshop recorded")).toBeVisible();
    await expect(canvas.getByText("Held on 20 December 2026.")).toBeVisible();
    await expect(args.onSubmit).toHaveBeenCalledWith({
      held_on: "2026-12-20",
      next_due_by: "",
    });
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};

export const DueDateRefusedDarkMode: Story = {
  ...DueDateRefused,
  globals: { colorScheme: "dark" },
};

export const RecordedDarkMode: Story = {
  ...Recorded,
  globals: { colorScheme: "dark" },
};
