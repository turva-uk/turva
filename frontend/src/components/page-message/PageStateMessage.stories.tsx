/**
 * PageStateMessage stories
 *
 * A state message written low on a page shows directly under its title.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@mantine/core";
import { IconAlertCircle, IconAlertTriangle } from "@/components/icons/appIcons";
import { BodyText, Heading, PageHeader } from "@/components/typography";
import { StoryNote } from "@/stories/variants";
import { PageMessageProvider } from "./PageMessageContext";
import PageStateMessage from "./PageStateMessage";

const meta: Meta<typeof PageStateMessage> = {
  title: "Page message/Page state message",
  component: PageStateMessage,
  parameters: {
    layout: "padded",
  },
};

export default meta;

type Story = StoryObj<typeof PageStateMessage>;

/** The linked hazard part of a mitigation, written after its description. */
function LinkedHazard() {
  return (
    <>
      <Heading>Linked hazard</Heading>
      <BodyText>Not available.</BodyText>
      <PageStateMessage
        icon={<IconAlertTriangle />}
        colour="warning"
        title="Linked hazard unavailable"
        description="HAZ-003 could not be read, so this mitigation does not show it."
      />
    </>
  );
}

export const WrittenLowOnThePage: Story = {
  render: () => (
    <PageMessageProvider>
      <Stack gap="lg">
        <PageHeader title="MIT-001: Repeat the reading" />
        <BodyText>The clinician repeats a reading that is out of range.</BodyText>
        <LinkedHazard />
      </Stack>
      <StoryNote>
        The message is written in the linked hazard part, at the bottom, and shows under the
        title. The part says one short line in its place.
      </StoryNote>
    </PageMessageProvider>
  ),
};

export const TwoMessages: Story = {
  render: () => (
    <PageMessageProvider>
      <Stack gap="lg">
        <PageHeader title="MIT-001: Repeat the reading" />
        <BodyText>The clinician repeats a reading that is out of range.</BodyText>
        <PageStateMessage
          icon={<IconAlertCircle />}
          colour="alert"
          title="This safety file does not validate"
          description="Two of its documents are missing a version."
        />
        <LinkedHazard />
      </Stack>
      <StoryNote>Two messages show under the title in the order they appeared.</StoryNote>
    </PageMessageProvider>
  ),
};

export const OutsideAPage: Story = {
  render: () => (
    <Stack gap="lg">
      <LinkedHazard />
      <StoryNote>
        With no page around it, as in a component&apos;s story, the card shows where it is
        written.
      </StoryNote>
    </Stack>
  ),
};
