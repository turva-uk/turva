/**
 * SupplierSourceForm Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import SupplierSourceForm from "./SupplierSourceForm";

const meta: Meta<typeof SupplierSourceForm> = {
  title: "Safety/Supplier source form",
  component: SupplierSourceForm,
  parameters: { layout: "padded" },
  args: { onSubmit: fn(), onCancel: fn() },
};

export default meta;
type Story = StoryObj<typeof SupplierSourceForm>;

export const Empty: Story = {};

/** Sent with nothing filled in: each missing part says what it needs. */
export const Incomplete: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Upload" }));
    await expect(canvas.getByText("Confirm the document holds no patient data.")).toBeVisible();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

/** The server found another document stating the same reference and version. */
export const SameVersionAsAnother: Story = {
  args: { clashWith: ["SRC-001"] },
};

export const Uploading: Story = {
  args: { saving: true },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
