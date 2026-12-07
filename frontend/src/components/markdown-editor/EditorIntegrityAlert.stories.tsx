/**
 * EditorIntegrityAlert Component Stories
 *
 * The loud failure of editing a safety document, for each way it happens.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import EditorIntegrityAlert from "./EditorIntegrityAlert";

const meta: Meta<typeof EditorIntegrityAlert> = {
  title: "Forms/Markdown editor/Integrity alert",
  component: EditorIntegrityAlert,
  parameters: { layout: "padded" },
};
export default meta;

type Story = StoryObj<typeof EditorIntegrityAlert>;

/** The server, or the browser, would not open the document for editing. */
export const CannotOpen: Story = {
  args: { failure: { kind: "cannot-open" } },
};

/** The browser refused the save before sending it, as `buildSave()` does. */
export const RefusedInTheBrowser: Story = {
  args: {
    failure: {
      kind: "not-saved",
      detail: "Nothing was saved. A part you changed would not be stored as you see it.",
      parts: ["Part 4"],
    },
  },
};

/** The server refused the save, with a 422 naming the parts concerned. */
export const RefusedByTheServer: Story = {
  args: {
    failure: {
      kind: "not-saved",
      detail:
        "Nothing was saved. Your change would alter how a part you did not edit reads, such " +
        "as where its links go or how its headings are numbered.",
      parts: ["Part 2", "Part 7"],
    },
  },
};

/** A refusal about the document as a whole, which names no part. */
export const RefusedForTheWholeDocument: Story = {
  args: {
    failure: {
      kind: "not-saved",
      detail: "Nothing was saved. The document would be larger than Turva can show and check.",
    },
  },
};

export const DarkModeCannotOpen: Story = {
  ...CannotOpen,
  globals: { colorScheme: "dark" },
};

export const DarkModeRefusedInTheBrowser: Story = {
  ...RefusedInTheBrowser,
  globals: { colorScheme: "dark" },
};

export const DarkModeRefusedByTheServer: Story = {
  ...RefusedByTheServer,
  globals: { colorScheme: "dark" },
};

export const DarkModeRefusedForTheWholeDocument: Story = {
  ...RefusedForTheWholeDocument,
  globals: { colorScheme: "dark" },
};
