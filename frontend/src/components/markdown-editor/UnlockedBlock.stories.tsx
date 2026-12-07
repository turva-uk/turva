/**
 * Unlocking Component Stories
 *
 * The warning before a locked part is unlocked, and the original copy
 * shown above the editor's once it is.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

import { OriginalCopy, UnlockConfirm } from "./UnlockedBlock";

const meta: Meta<typeof UnlockConfirm> = {
  title: "Forms/Markdown editor/Unlocking",
  component: UnlockConfirm,
  parameters: { layout: "padded" },
  args: { opened: true, lost: [], onClose: fn(), onAccept: fn() },
};

export default meta;
type Story = StoryObj<typeof UnlockConfirm>;

/** Every word survives: the pop-up only warns that the layout may change. */
export const NoWordsLost: Story = {};

/** Words the editor cannot show: the pop-up names each one. */
export const WordsLost: Story = {
  args: { lost: ["Signed", "for", "the", "fictional", "Riverbank", "deployment"] },
};

/** The original copy, as shown above the editor's, naming what is lost. */
export const Original: StoryObj<typeof OriginalCopy> = {
  render: () => (
    <OriginalCopy
      text="Reviewed at the **fictional** safety board in March."
      lost={["Signed", "for"]}
    />
  ),
};

export const WordsLostDarkMode: Story = { ...WordsLost, globals: { colorScheme: "dark" } };

export const OriginalDarkMode: StoryObj<typeof OriginalCopy> = {
  ...Original,
  globals: { colorScheme: "dark" },
};
