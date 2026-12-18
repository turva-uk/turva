/**
 * LockedText Component Stories
 *
 * Turva's note over a part it cannot edit safely, as a locked part and a
 * card both show it. Fictional text.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { MarkdownView } from "@/components/typography";
import LockedText, { LOCKED_NOTE } from "./LockedText";

const meta: Meta<typeof LockedText> = {
  title: "Forms/Markdown editor/Locked text",
  component: LockedText,
  parameters: { layout: "padded" },
  args: {
    note: LOCKED_NOTE,
    children: (
      <MarkdownView
        source={'<div class="sign-off">Signed for the fictional Riverbank deployment.</div>'}
      />
    ),
  },
};
export default meta;

type Story = StoryObj<typeof LockedText>;

/** A part of raw HTML, shown as its characters. */
export const RawHtml: Story = {};

export const DarkMode: Story = { globals: { colorScheme: "dark" } };
