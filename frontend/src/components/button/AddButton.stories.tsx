/**
 * AddButton Storybook Stories
 *
 * Demonstrates the AddButton component with real pseudo states.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import AddButton from "./AddButton";
import { StateRow } from "@/stories/variants";
import { Group } from "@mantine/core";

const meta: Meta<typeof AddButton> = {
  title: "Button/Add button",
  component: AddButton,
  parameters: {
    layout: "padded",
  },
  args: {
    label: "Add user",
    onClick: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof AddButton>;

/** Default interactive AddButton. */
export const Default: Story = {};

/** A complete action label at a phone-sized content width, in both schemes. */
export const LongAction: Story = {
  args: { label: "Record a mitigation for this hazard" },
  decorators: [
    (Story) => (
      <div style={{ width: 260 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const button = canvasElement.querySelector("button")!;
    const label = button.querySelector<HTMLElement>(".mantine-Button-label")!;
    await expect(button.getBoundingClientRect().width).toBeLessThanOrEqual(260);
    await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth + 1);
    await expect(label.scrollHeight).toBeLessThanOrEqual(label.clientHeight + 1);
    await expect(button.getBoundingClientRect().height).toBeGreaterThan(44);
  },
};

/** All interaction states side-by-side. */
export const States: Story = {
  render: () => (
    <Group gap="xl">
      <StateRow label="default">
        <AddButton label="Add user" />
      </StateRow>
      <StateRow label="hover" state="hover">
        <AddButton label="Add user" />
      </StateRow>
      <StateRow label="active" state={["hover", "active"]}>
        <AddButton label="Add user" />
      </StateRow>
      <StateRow label="focus-visible" state="focus-visible">
        <AddButton label="Add user" />
      </StateRow>
      <StateRow label="disabled">
        <AddButton label="Add user" disabled />
      </StateRow>
    </Group>
  ),
};

export const DarkMode: Story = {
  ...Default,
  globals: { colorScheme: "dark" },
};
