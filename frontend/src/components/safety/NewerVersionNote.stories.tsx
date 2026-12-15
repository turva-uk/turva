/**
 * NewerVersionNote Storybook Stories
 *
 * The line beside Save once a check in the background finds that somebody
 * saved a newer version of the open record or document.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { NEWER_BESIDE_RECORD_SAVE, NEWER_BESIDE_SAVE } from "./documentSaveOutcome";
import NewerVersionNote from "./NewerVersionNote";

const meta: Meta<typeof NewerVersionNote> = {
  title: "Safety/Newer version note",
  component: NewerVersionNote,
  parameters: { layout: "padded" },
  args: { message: NEWER_BESIDE_RECORD_SAVE },
};

export default meta;
type Story = StoryObj<typeof NewerVersionNote>;

/** Beside a hazard's or mitigation's Save. */
export const Record: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
      NEWER_BESIDE_RECORD_SAVE,
    );
  },
};

/** Beside a safety document's Save. */
export const Document: Story = { args: { message: NEWER_BESIDE_SAVE } };

/** Before any newer version is found: nothing is shown. */
export const NothingFound: Story = {
  args: { message: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("status")).toBeNull();
  },
};

export const RecordDarkMode: Story = { ...Record, globals: { colorScheme: "dark" } };
