import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import BodyText from "./BodyText";
import VersionReference from "./VersionReference";

const REFERENCE = "0123456789abcdef0123456789abcdef01234567";

const meta: Meta<typeof VersionReference> = {
  title: "Foundations/Typography/Version reference",
  component: VersionReference,
  args: { reference: REFERENCE },
  parameters: { layout: "padded" },
  render: (args) => (
    <BodyText>
      Version 3, reference <VersionReference {...args} />
    </BodyText>
  ),
};

export default meta;
type Story = StoryObj<typeof VersionReference>;

/** In a sentence, with the full reference in the tooltip on hover. */
export const InASentence: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(canvas.getByText("01234567"));
    const tooltip = await within(document.body).findByRole("tooltip");
    await expect(tooltip).toHaveTextContent(`Saved version ${REFERENCE}`);
  },
};

export const DarkMode: Story = {
  ...InASentence,
  globals: { colorScheme: "dark" },
};
