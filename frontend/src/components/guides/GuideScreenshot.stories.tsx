/**
 * A screenshot of Turva in a guide, with a red highlight on what the guide
 * asks the reader to do. The pictures and their highlights are the ones
 * `just guide-screenshots` took for "Create a safety file".
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { guideHighlights } from "@/guides/highlights";
import GuideScreenshot from "./GuideScreenshot";

const GUIDE = "guides/create-a-safety-file";

/** One of the guide's pictures, with the highlights recorded for it. */
function picture(name: string, alt: string) {
  const image = `${GUIDE}/${name}.png`;

  return { image, alt, highlights: guideHighlights(image) };
}

const meta: Meta<typeof GuideScreenshot> = {
  title: "Guides/Guide screenshot",
  component: GuideScreenshot,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof GuideScreenshot>;

/** A button to press. */
export const Press: Story = {
  args: picture(
    "01-start-a-new-file",
    "Your safety files with no files yet, and the Create safety file button on the card in the middle",
  ),
};

/** A field to type into. */
export const Type: Story = {
  args: picture(
    "02-system-name",
    "The create page, with a system name typed into the System name field",
  ),
};

/** A choice to make. */
export const Choose: Story = {
  args: picture(
    "03-standard",
    "The create page, with DCB0160 - deploying a system chosen under Standard",
  ),
};

/** Something to read. */
export const Read: Story = {
  args: picture(
    "06-recorded-in-your-name",
    "The note above the form, saying whose name the first version is recorded in, with its Check your profile button",
  ),
};

/** A picture with no highlight recorded: the picture alone. */
export const NoHighlight: Story = {
  args: { ...picture("08-file-created", "The new safety file's page"), highlights: [] },
};
