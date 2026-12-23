/**
 * WorkshopCard Storybook Stories
 *
 * A safety file's workshops on its overview (ADR 0019). Its button opens the
 * file's Workshops page, where they are listed and recorded.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import WorkshopCard from "./WorkshopCard";
import { NO_WORKSHOPS, RECORDED_WORKSHOPS } from "@/test/safetyFile";

const meta: Meta<typeof WorkshopCard> = {
  title: "Safety/Workshop card",
  component: WorkshopCard,
  parameters: { layout: "padded" },
  args: { record: NO_WORKSHOPS, onOpen: fn() },
};

export default meta;
type Story = StoryObj<typeof WorkshopCard>;

/** No workshop recorded yet. */
export const NoneRecorded: Story = {};

/** The last workshop gave a day the next is due by. Its button opens the Workshops page. */
export const Recorded: Story = {
  args: { record: RECORDED_WORKSHOPS },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Open workshops" }));

    await expect(args.onOpen).toHaveBeenCalled();
  },
};

/** The workshops could not be read: said in red, with nothing offered. */
export const CouldNotBeRead: Story = {
  args: { record: { latest: null }, error: "The safety file is busy." },
};

export const DarkMode: Story = {
  args: { record: RECORDED_WORKSHOPS },
  globals: { colorScheme: "dark" },
};
