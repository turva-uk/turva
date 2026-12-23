/**
 * WorkshopTable Storybook Stories
 *
 * Every clinical safety workshop a safety file records, newest held first
 * (ADR 0019).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import WorkshopTable from "./WorkshopTable";
import { DETAILED_WORKSHOP, LATE_RECORDED_WORKSHOPS } from "@/test/safetyFile";

const meta: Meta<typeof WorkshopTable> = {
  title: "Safety/Workshop table",
  component: WorkshopTable,
  parameters: { layout: "padded" },
  args: { workshops: LATE_RECORDED_WORKSHOPS.workshops, onOpen: fn(), onRecord: fn() },
};

export default meta;
type Story = StoryObj<typeof WorkshopTable>;

/**
 * Read by the accountable CSO, who may record one. The workshop held on 30
 * November was recorded after the one held on 14 December, so it is first
 * and is the one reminders go by. It has no title, so it is called by the
 * day it was held.
 */
export const Recorded: Story = {};

/** A workshop with a title, then a later one with none. */
export const WithDetails: Story = {
  args: {
    workshops: [
      DETAILED_WORKSHOP,
      {
        ...DETAILED_WORKSHOP,
        number: 2,
        held_on: "2026-12-21",
        title: null,
        reason: null,
        attendees: [],
        has_minutes: false,
      },
    ],
  },
};

/** Read by someone who may not record one, such as a collaborator: the list alone. */
export const ReadOnly: Story = { args: { onRecord: undefined } };

/** None recorded yet, read by the accountable CSO: a card records the first. */
export const NoneRecorded: Story = { args: { workshops: [] } };

/** None recorded yet, read by someone who may not record one. */
export const NoneRecordedReadOnly: Story = { args: { workshops: [], onRecord: undefined } };

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
