/**
 * The foot of a guide: its NHS England sources and its
 * version, as the guide page shows them.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { GUIDES } from "@/guides/registry";
import GuideSources from "./GuideSources";

const meta: Meta<typeof GuideSources> = {
  title: "Guides/Guide sources",
  component: GuideSources,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof GuideSources>;

/** "Create a safety file": a standard, which may only be copied, and a page under the licence. */
export const CreateASafetyFile: Story = {
  args: { guide: GUIDES[0] },
};

/** A guide citing only an Information Standard. */
export const StandardOnly: Story = {
  args: {
    guide: { ...GUIDES[0], sources: [GUIDES[0].sources[0]] },
  },
};
