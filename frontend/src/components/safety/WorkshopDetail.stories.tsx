/**
 * WorkshopDetail Storybook Stories
 *
 * One clinical safety workshop on its own page: every detail recorded and
 * its minutes (ADR 0019).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import {
  DETAILED_WORKSHOP,
  RECORDED_WORKSHOPS,
  SAMPLE_FILE,
  SAMPLE_MINUTES_READING,
} from "@/test/safetyFile";
import WorkshopDetail from "./WorkshopDetail";

const meta: Meta<typeof WorkshopDetail> = {
  title: "Safety/Workshop detail",
  component: WorkshopDetail,
  parameters: { layout: "padded" },
  args: {
    workshop: DETAILED_WORKSHOP,
    minutes: SAMPLE_MINUTES_READING,
    slug: SAMPLE_FILE.slug,
    onEditMinutes: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof WorkshopDetail>;

/** Every detail given and minutes written, read by someone who may edit the file. */
export const WithMinutes: Story = {};

/** No minutes yet: someone who may edit the file is offered Write minutes. */
export const NoMinutes: Story = { args: { minutes: null } };

/** Recorded with the day alone, read by someone who may only read the file. */
export const DayAloneReadOnly: Story = {
  args: {
    workshop: RECORDED_WORKSHOPS.latest ?? DETAILED_WORKSHOP,
    minutes: null,
    onEditMinutes: undefined,
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
