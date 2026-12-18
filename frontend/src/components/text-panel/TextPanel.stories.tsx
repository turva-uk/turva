/**
 * TextPanel Component Stories
 *
 * A labelled box for one copy of a text, filled for a copy that is only
 * read, outlined for the copy being edited.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { BodyText } from "@/components/typography";
import { VariantRow, VariantStack } from "@/stories/variants";
import TextPanel from "./TextPanel";
import { LONG_TEXT, SHORT_TEXT } from "./samples";

const meta: Meta<typeof TextPanel> = {
  title: "Text panels/Text panel",
  component: TextPanel,
  parameters: { layout: "padded" },
};
export default meta;

type Story = StoryObj<typeof TextPanel>;

/** A copy that is only read: pale grey, with no border. */
export const Filled: Story = {
  render: () => (
    <TextPanel label="Original text" variant="filled">
      <BodyText>{SHORT_TEXT}</BodyText>
    </TextPanel>
  ),
};

/** The copy being edited: a light border, with no background. */
export const Outlined: Story = {
  render: () => (
    <TextPanel label="Edited text (text causing formatting issues removed)" variant="outlined">
      <BodyText>{SHORT_TEXT}</BodyText>
    </TextPanel>
  ),
};

/** Both variants, each holding a short and a long text. */
export const AllVariants: Story = {
  render: () => (
    <VariantStack>
      {(["filled", "outlined"] as const).map((variant) => (
        <VariantRow key={variant} label={`variant="${variant}"`} horizontal={false}>
          <TextPanel label="Short text" variant={variant}>
            <BodyText>{SHORT_TEXT}</BodyText>
          </TextPanel>
          <TextPanel label="Long text" variant={variant}>
            <BodyText>{LONG_TEXT}</BodyText>
          </TextPanel>
        </VariantRow>
      ))}
    </VariantStack>
  ),
};

export const DarkModeFilled: Story = {
  ...Filled,
  globals: { colorScheme: "dark" },
};

export const DarkModeOutlined: Story = {
  ...Outlined,
  globals: { colorScheme: "dark" },
};

export const DarkModeAllVariants: Story = {
  ...AllVariants,
  globals: { colorScheme: "dark" },
};
