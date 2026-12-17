/**
 * QuotedText Component Stories
 *
 * The grey box round the document's own words, as a version card shows
 * each version. Fictional text.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";

import { BodyText, MarkdownView } from "@/components/typography";
import QuotedText from "./QuotedText";

const meta: Meta<typeof QuotedText> = {
  title: "Text panels/Quoted text",
  component: QuotedText,
  parameters: { layout: "padded" },
};
export default meta;

type Story = StoryObj<typeof QuotedText>;

/** A form field's value, its lines as typed. */
export const FieldValue: Story = {
  render: () => (
    <QuotedText>
      <BodyText preserveLines>Readings are reviewed in a daily batch.</BodyText>
    </QuotedText>
  ),
};

/** A part of a document, drawn as a reader shows it. */
export const DocumentPart: Story = {
  render: () => (
    <QuotedText>
      <MarkdownView source={"Three hazards remain open, and **each** has a named owner."} />
    </QuotedText>
  ),
};

/** A long word breaks inside the box. */
export const LongWord: Story = {
  render: () => (
    <QuotedText>
      <BodyText>
        https://riverbank.example.nhs.uk/a-very-long-fictional-address-with-no-spaces
      </BodyText>
    </QuotedText>
  ),
};

export const DarkModeFieldValue: Story = { ...FieldValue, globals: { colorScheme: "dark" } };
export const DarkModeDocumentPart: Story = {
  ...DocumentPart,
  globals: { colorScheme: "dark" },
};
