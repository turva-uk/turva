/**
 * ResponsiblePersonField Storybook Stories
 *
 * The people come from `SAMPLE_RESPONSIBLE_PEOPLE`, the sample file's
 * team. No story reaches the network.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { SAMPLE_RESPONSIBLE, SAMPLE_RESPONSIBLE_PEOPLE } from "@/test/safetyFile";

import ResponsiblePersonField, {
  type ResponsiblePersonFieldProps,
} from "./ResponsiblePersonField";

/** Holds the chosen address, as a form does. */
function Chooser(props: ResponsiblePersonFieldProps) {
  const [value, setValue] = useState(props.value);

  return (
    <ResponsiblePersonField
      {...props}
      value={value}
      onChange={(email) => {
        setValue(email);
        props.onChange(email);
      }}
    />
  );
}

const meta: Meta<typeof ResponsiblePersonField> = {
  title: "Safety/Responsible person field",
  component: ResponsiblePersonField,
  parameters: { layout: "padded" },
  args: {
    choices: SAMPLE_RESPONSIBLE,
    value: "cso@riverbank.example.nhs.uk",
    onChange: fn(),
  },
  render: (args) => <Chooser {...args} />,
};

export default meta;
type Story = StoryObj<typeof ResponsiblePersonField>;

export const Chosen: Story = {};

export const ChoosingSomeoneElse: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByRole("combobox", { name: "Responsible person" }));
    await userEvent.click(
      await body.findByRole("option", {
        name: "Sam Whitlock (it.lead@riverbank.example.nhs.uk)",
      }),
    );

    await expect(args.onChange).toHaveBeenLastCalledWith("it.lead@riverbank.example.nhs.uk");
  },
};

export const NobodyChosenYet: Story = {
  args: { value: "" },
};

/** A record whose person has left the team keeps them until somebody else is chosen. */
export const NoLongerOnTheTeam: Story = {
  args: { value: "j.okafor@riverbank.example.nhs.uk" },
};

export const RefusedBySaving: Story = {
  args: { error: "Choose someone on this file's clinical safety team." },
};

export const AnAccountWithNoName: Story = {
  args: {
    choices: {
      state: "ready",
      people: [
        ...SAMPLE_RESPONSIBLE_PEOPLE,
        { name: "", email: "no.name@riverbank.example.nhs.uk" },
      ],
    },
  },
};

export const NobodyToName: Story = {
  args: { choices: { state: "ready", people: [] }, value: "" },
};

export const ReadOnly: Story = {
  args: { readOnly: true },
};

export const FailedToLoad: Story = {
  args: {
    choices: {
      state: "failed",
      message: "Could not reach Turva. Check your connection and try again.",
    },
  },
};

export const Loading: Story = {
  args: { choices: { state: "loading" } },
};

export const DarkMode: Story = {
  args: { value: "j.okafor@riverbank.example.nhs.uk" },
  globals: { colorScheme: "dark" },
};
