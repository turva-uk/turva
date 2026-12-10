import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";
import { IconAlertCircle } from "@/components/icons/appIcons";
import { ErrorMessage } from "@/components/typography";
import { StoryNote, VariantStack } from "@/stories/variants";
import FieldNotice from "./FieldNotice";
import StateMessage from "./StateMessage";
import StatusLine from "./StatusLine";

const HIDDEN_CHARACTER =
  "A zero-width space, which cannot be seen, was taken out of what you pasted. Nothing you can see has changed.";

const meta: Meta<typeof FieldNotice> = {
  title: "Message cards/Field notice",
  component: FieldNotice,
  parameters: { layout: "padded" },
  args: {
    title: "Pasted with hidden characters taken out",
    description: HIDDEN_CHARACTER,
  },
};

export default meta;
type Story = StoryObj<typeof FieldNotice>;

/** After pasting "Dosefive mg" with a zero-width space hidden between the words. */
export const HiddenCharacter: Story = {};

/** A character that controls text direction can reorder the words, so it asks for a check. */
export const DirectionControl: Story = {
  args: {
    description:
      "Characters that cannot be seen were taken out of what you pasted: a zero-width space and a right-to-left override. One changes the order text is shown in, so check the words read as you expect.",
  },
};

/** After a paste from Word. */
export const PastedWithFormatting: Story = {
  args: {
    title: "Pasted with its formatting",
    description:
      "Its headings, bold and italic text, lists, tables and links were kept. Review it before saving. Left out: styles and fonts.",
  },
};

/** Nothing happened, and the person is told why. */
export const NothingPasted: Story = {
  args: {
    title: "Nothing was pasted",
    description:
      "A locked part cannot be pasted over: put the cursor in the text, then paste again.",
  },
};

/** The title alone. */
export const TitleOnly: Story = {
  args: { description: undefined },
};

/** Beside Turva's other messages, each labelled with what it is for. */
export const BesideTheOtherMessages: Story = {
  render: () => (
    <VariantStack>
      <Box>
        <FieldNotice
          title="Pasted with hidden characters taken out"
          description={HIDDEN_CHARACTER}
        />
        <StoryNote>
          Field notice: important about one field or part of a page, not an error
        </StoryNote>
      </Box>
      <Box>
        <StatusLine
          variant="warning"
          title="Pasted with hidden characters taken out"
          description={HIDDEN_CHARACTER}
        />
        <StoryNote>Status line: text alone, for a modal or a narrow page</StoryNote>
      </Box>
      <Box>
        <StateMessage
          icon={<IconAlertCircle />}
          colour="update"
          title="Pasted with hidden characters taken out"
          description={HIDDEN_CHARACTER}
        />
        <StoryNote>
          State message in the pale wash: a whole page&apos;s state, with a heading
        </StoryNote>
      </Box>
      <Box>
        <ErrorMessage>Enter the dose in milligrams.</ErrorMessage>
        <StoryNote>Error message: an error about one field</StoryNote>
      </Box>
    </VariantStack>
  ),
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
