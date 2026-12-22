/**
 * SafetyCaseTable Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Stack } from "@mantine/core";
import ExtraButton from "@/components/button/ExtraButton";
import SafetyCaseTable from "./SafetyCaseTable";
import { SAMPLE_FILE, SAMPLE_FILES, SAMPLE_UNAVAILABLE_FILE } from "@/test/safetyFile";

const meta: Meta<typeof SafetyCaseTable> = {
  title: "Safety/Safety case table",
  component: SafetyCaseTable,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof SafetyCaseTable>;

export const Default: Story = {
  args: { cases: SAMPLE_FILES, onSelect: fn() },
};

/**
 * The safety files page's table: the "Create safety file" icon sits in the
 * bar, before search and the filter by standard and visibility.
 */
export const WithAddButton: Story = {
  args: {
    ...Default.args,
    action: <ExtraButton aria-label="Create safety file" onClick={fn()} />,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Create safety file" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Filter safety files" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Sort by System" })).toBeVisible();
  },
};

export const WithAFileUnderAnNda: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Under NDA: not shareable")).toBeVisible();
  },
  args: {
    cases: [{ ...SAMPLE_FILE, under_nda: true }, ...SAMPLE_FILES.slice(1)],
    onSelect: fn(),
  },
};

/**
 * A file whose team cannot be read, as its organisation's CSOs see it: its
 * name and organisation, marked unavailable, with no way to open it.
 */
export const WithAnUnavailableFile: Story = {
  args: { cases: [SAMPLE_UNAVAILABLE_FILE, ...SAMPLE_FILES], onSelect: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Unavailable")).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /Community pharmacy referrals/ }),
    ).toBeNull();
    await userEvent.click(canvas.getByText("Community pharmacy referrals"));
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};

export const WithAnUnavailableFileDark: Story = {
  ...WithAnUnavailableFile,
  globals: { colorScheme: "dark" },
};

export const Empty: Story = {
  args: { cases: [], onSelect: fn() },
};

export const DarkMode: Story = {
  ...Default,
  globals: { colorScheme: "dark" },
};

/** The 720px reflow viewport leaves 688px inside Storybook's padding. */
export const NarrowRecordActions: Story = {
  ...Default,
  render: (args) => (
    <Stack maw={688}>
      <SafetyCaseTable {...args} />
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("button", { name: "BP@Home remote blood pressure monitoring" }),
    ).toBeVisible();
    await expect(canvas.getByText("1 Mar 2026")).toHaveAttribute(
      "datetime",
      "2026-03-01T09:00:00Z",
    );
    await expect(canvas.queryByText(/Invalid date/i)).toBeNull();
    await expect(canvasElement.ownerDocument.documentElement.scrollWidth).toBeLessThanOrEqual(
      canvasElement.ownerDocument.defaultView!.innerWidth,
    );
  },
};
