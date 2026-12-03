import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";
import Image from "./Image";

/** A picture Storybook serves from `public/`. */
const SAMPLE = `${import.meta.env.BASE_URL}belt-spinner-still.png`;

const meta = {
  title: "Images/Image",
  component: Image,
  parameters: {
    layout: "padded",
  },
  args: {
    src: SAMPLE,
    alt: "Turva's belt spinner, standing still",
  },
} satisfies Meta<typeof Image>;

export default meta;
type Story = StoryObj<typeof meta>;

/** At the full width of a narrow container. */
export const Default: Story = {
  render: (args) => (
    <Box maw="20rem">
      <Image {...args} />
    </Box>
  ),
};
