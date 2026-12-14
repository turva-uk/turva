/**
 * GuidanceNote Component Stories
 *
 * Standing guidance, quieter than `StateMessage`: a plain card with a thin
 * stripe in its status colour down the left edge.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { List, Text } from "@mantine/core";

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
 * The height Turva's other buttons stand at, `md`, read from Mantine's own
 * sizes. Mantine defines them on each button, so it is measured inside one.
 */
function standardButtonHeight(button: HTMLElement): number {
  const probe = button.ownerDocument.createElement("div");
  probe.style.position = "absolute";
  probe.style.height = "var(--button-height-md)";
  button.append(probe);

  const height = probe.getBoundingClientRect().height;
  probe.remove();

  return height;
}

/**
 * A nudge with a button: the note says why, the button goes there. The
 * button is an outline one, so the page's main action keeps the filled one.
 * It stands as tall as every other button.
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
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("link", { name: "Check your profile" });
    const height = button.getBoundingClientRect().height;
    const standard = standardButtonHeight(button);

    await expect(standard).toBeGreaterThan(0);
    await expect(height).toBeCloseTo(standard, 0);

    // A link does not centre its words the way a <button> does, so check it
    const box = button.getBoundingClientRect();
    const words = within(button).getByText("Check your profile").getBoundingClientRect();
    await expect(
      Math.abs(words.top - box.top - (box.bottom - words.bottom)),
    ).toBeLessThanOrEqual(1);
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
          <BodyText>The 6th table in the Word document was read.</BodyText>
        </List.Item>
        <List.Item>
          <BodyText>
            The supplier's table has{" "}
            <Text component="strong" inherit fw={700} c="var(--error-color)">
              3 rows
            </Text>
            . Turva{" "}
            <Text component="strong" inherit fw={700} c="var(--error-color)">
              copied 2
            </Text>{" "}
            and{" "}
            <Text component="strong" inherit fw={700} c="var(--error-color)">
              could not copy 1
            </Text>
            .
          </BodyText>
        </List.Item>
        <List.Item>
          <BodyText>
            Please open your copy of the supplier's document and check that every hazard in it
            appears below. Turva may have missed one.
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
