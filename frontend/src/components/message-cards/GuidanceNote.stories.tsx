/**
 * GuidanceNote Component Stories
 *
 * Standing guidance, quieter than `StateMessage`: a plain card with a thin
 * stripe in its status colour down the left edge.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { IconAlertTriangle, IconUser } from "@/components/icons/appIcons";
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

export const WithActionDarkMode: Story = {
  ...WithAction,
  globals: { colorScheme: "dark" },
};

/**
 * Buttons that act on the page rather than go somewhere, side by side, as
 * on a part of a document the editor keeps locked.
 */
export const WithButtons: Story = {
  args: {
    title: "This part is locked",
    description:
      "Turva cannot edit its formatting safely, so it is kept exactly as it is. You can unlock it to edit it.",
    action: [
      { label: "Unlock to edit", onClick: fn() },
      { label: "Delete this part", onClick: fn() },
    ],
  },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Unlock to edit" }),
    );

    const [unlock] = Array.isArray(args.action) ? args.action : [];

    await expect(unlock && "onClick" in unlock ? unlock.onClick : null).toHaveBeenCalledTimes(
      1,
    );
  },
};

export const WithButtonsDarkMode: Story = {
  ...WithButtons,
  globals: { colorScheme: "dark" },
};
