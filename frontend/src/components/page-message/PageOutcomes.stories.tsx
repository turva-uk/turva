/**
 * PageOutcomes stories
 *
 * A group of messages written low on a page shows under its title whole,
 * in the order it is written, with its link beside its card.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@mantine/core";
import { FormStatus } from "@/components/form/Form";
import { BodyText, ExternalTextLink, PageHeader } from "@/components/typography";
import { StoryNote } from "@/stories/variants";
import { PageMessageProvider } from "./PageMessageContext";
import PageOutcomes from "./PageOutcomes";

const meta: Meta<typeof PageOutcomes> = {
  title: "Page message/Page outcomes",
  component: PageOutcomes,
  parameters: {
    layout: "padded",
  },
};

export default meta;

type Story = StoryObj<typeof PageOutcomes>;

/** A refused save and the count of parts to check, written after the page's introduction. */
function Outcomes() {
  return (
    <PageOutcomes>
      <FormStatus
        variant="validation_error"
        title="Please check the highlighted parts"
        description="1 part needs attention."
        takesFocus={false}
      />
      <FormStatus
        variant="error"
        title="Nothing was saved: this document changed"
        description="Somebody saved the plan after you opened it."
        takesFocus={false}
      />
      <ExternalTextLink href="/safety-files/demo/documents/clinical-risk-management-plan">
        Open the latest version in another tab without losing this draft
      </ExternalTextLink>
    </PageOutcomes>
  );
}

export const WrittenLowOnThePage: Story = {
  render: () => (
    <PageMessageProvider>
      <Stack gap="lg">
        <PageHeader title="Clinical risk management plan" />
        <BodyText>How the risks of BP@Home are managed.</BodyText>
        <Outcomes />
      </Stack>
      <StoryNote>
        The group is written after the introduction and shows under the title, in its own order,
        with the link straight after the card it belongs to.
      </StoryNote>
    </PageMessageProvider>
  ),
};

export const OutsideAPage: Story = {
  render: () => (
    <Stack gap="lg">
      <Outcomes />
      <StoryNote>With no page title, the group shows where it is written.</StoryNote>
    </Stack>
  ),
};

export const DarkMode: Story = {
  ...WrittenLowOnThePage,
  globals: { colorScheme: "dark" },
};
