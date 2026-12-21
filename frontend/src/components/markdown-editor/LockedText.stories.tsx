/**
 * LockedText Component Stories
 *
 * Turva's note over a part it cannot edit safely, as a locked part and a
 * card both show it. Fictional text.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import LockedText, { LOCKED_NOTE, PartSource } from "./LockedText";

const meta: Meta<typeof LockedText> = {
  title: "Forms/Markdown editor/Locked text",
  component: LockedText,
  parameters: { layout: "padded" },
  args: {
    note: LOCKED_NOTE,
    children: (
      <PartSource
        text={'<div class="sign-off">Signed for the fictional Riverbank deployment.</div>'}
      />
    ),
  },
};
export default meta;

type Story = StoryObj<typeof LockedText>;

/** A part of raw HTML, shown as its characters. */
export const RawHtml: Story = {};

/** A callout, which nobody can make in the editor: its source, line for line, never drawn. */
export const Callout: Story = {
  args: {
    children: (
      <PartSource
        text={
          '!!! note "Check the dose"\n    Before every **fictional** clinic.\n\n    And after it.'
        }
      />
    ),
  },
};

export const DarkMode: Story = { globals: { colorScheme: "dark" } };
export const DarkModeCallout: Story = { ...Callout, globals: { colorScheme: "dark" } };
