/**
 * SupplierSourceDetail Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Stack } from "@mantine/core";
import { StoryNote } from "@/stories/variants";
import SupplierSourceDetail from "./SupplierSourceDetail";
import { SAMPLE_SOURCE, SAMPLE_SOURCE_HISTORY, WITHDRAWN_SOURCE } from "@/test/safetyFile";

const meta: Meta<typeof SupplierSourceDetail> = {
  title: "Safety/Supplier source detail",
  component: SupplierSourceDetail,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <Stack>
        <Story />
        <StoryNote>A fictional supplier document, for interface testing.</StoryNote>
      </Stack>
    ),
  ],
  args: {
    source: SAMPLE_SOURCE,
    uploadedBy: SAMPLE_SOURCE_HISTORY[0],
    onDownload: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof SupplierSourceDetail>;

/** A member of the file's team, who may download the original. */
export const ForTheTeam: Story = {};

/** A reader who may see the record but never the supplier's document. */
export const ForAReader: Story = {
  args: { onDownload: undefined },
};

/** Withdrawn with a reason, and its original no longer held. */
export const WithdrawnAndMissing: Story = {
  args: { source: WITHDRAWN_SOURCE },
};

export const Downloading: Story = {
  args: { downloading: true },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
