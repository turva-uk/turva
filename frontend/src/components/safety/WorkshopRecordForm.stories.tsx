/**
 * WorkshopRecordForm Storybook Stories
 *
 * The form that records a clinical safety workshop, on the file's Record a
 * workshop page: the day it was held, and optionally the day the next is
 * due by, a title and who attended (ADR 0019). The save is a
 * stub, so nothing leaves the page.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { SAMPLE_ATTENDEE_NAMES } from "@/test/safetyFile";
import WorkshopRecordForm from "./WorkshopRecordForm";

const meta: Meta<typeof WorkshopRecordForm> = {
  title: "Safety/Workshop record form",
  component: WorkshopRecordForm,
  parameters: { layout: "padded" },
  args: {
    today: "2026-12-23",
    attendeeNames: SAMPLE_ATTENDEE_NAMES,
    onSuccess: fn(),
    onCancel: fn(),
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

/**
 * Every field filled in: a title, a member chosen beside Other, with the
 * names typed for it, and the minutes.
 */
export const EveryDetail: Story = {
  play: async () => {
    const canvas = within(document.body);

    await userEvent.type(await canvas.findByLabelText(/Held on/), "20/12/2026");
    await userEvent.tab();
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Title" }),
      "Ward expansion review",
    );
    // The field's input lets clicks through to the box, so open it from its label.
    await userEvent.click(canvas.getByText("Attendees", { selector: "label" }));
    await userEvent.click(await canvas.findByRole("option", { name: "Fictional Sam Okafor" }));
    await userEvent.click(await canvas.findByRole("option", { name: "Other" }));
    await userEvent.type(
      canvas.getByRole("textbox", { name: /Other attendees/ }),
      "Fictional Visitor from the supplier, Fictional Ward Manager",
    );
    const minutes = await canvas.findByRole("textbox", { name: "Minutes" });
    await userEvent.click(minutes);
    await userEvent.type(minutes, "Two hazards found, both logged.");
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    await expect(canvas.getByRole("button", { name: "Remove Other" })).toBeVisible();
    await expect(canvas.queryByRole("listbox")).toBeNull();
    await expect(minutes).toHaveTextContent("Two hazards found, both logged.");
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};

export const DueDateRefusedDarkMode: Story = {
  ...DueDateRefused,
  globals: { colorScheme: "dark" },
};

export const EveryDetailDarkMode: Story = {
  ...EveryDetail,
  globals: { colorScheme: "dark" },
};
