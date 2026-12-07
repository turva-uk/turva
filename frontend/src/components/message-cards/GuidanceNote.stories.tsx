/**
 * GuidanceNote Component Stories
 *
 * Standing guidance, quieter than `StateMessage`: a plain card with a thin
 * stripe in its status colour down the left edge.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";

import { List } from "@mantine/core";

import { IconAlertCircle, IconAlertTriangle, IconUser } from "@/components/icons/appIcons";
import { BodyText } from "@/components/typography";
import GuidanceNote from "./GuidanceNote";

const meta: Meta<typeof GuidanceNote> = {
  title: "Message cards/Guidance note",
  component: GuidanceNote,
  parameters: { layout: "padded" },
  args: {
    icon: <IconAlertTriangle />,
    colour: "warning",
    title: "Appointment is not professional verification",
    description:
      "Check competence through your organisation's own governance. Turva requires the person's verified email and profile declaration, but does not check the public register.",
  },
};

export default meta;

type Story = StoryObj<typeof GuidanceNote>;

/** A caution that is always on the page, as on an organisation's page. */
export const Warning: Story = {};

/**
 * A nudge with a button: the note says why, the button goes there. The
 * button is an outline one, so the page's main action keeps the filled one.
 */
export const WithAction: Story = {
  args: {
    icon: <IconUser />,
    colour: "info",
    title: "Recorded in your name: Dr Anita Patel",
    description:
      "The first version is attributed to you. Check your profile and CSO declaration are right before creating it.",
    action: { label: "Check your profile", to: "/settings/profile" },
  },
};

/** Several points as a list, as the reading page gives them. */
export const WithList: Story = {
  args: {
    icon: <IconAlertCircle />,
    colour: "info",
    title: "Copies, not the original document",
    description: (
      <List>
        <List.Item>
          <BodyText>
            The supplier's table has 3 rows. Turva copied 2, and could not copy 1: it is listed
            below for you to check by hand.
          </BodyText>
        </List.Item>
        <List.Item>
          <BodyText>
            Check each against the document, because Turva may have missed a hazard.
          </BodyText>
        </List.Item>
      </List>
    ),
  },
};

export const WithListDarkMode: Story = {
  ...WithList,
  globals: { colorScheme: "dark" },
};

export const WithActionDarkMode: Story = {
  ...WithAction,
  globals: { colorScheme: "dark" },
};
