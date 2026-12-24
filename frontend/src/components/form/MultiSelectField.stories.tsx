import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@mantine/core";
import BaseCard from "@/components/base-card/BaseCard";
import MultiSelectField from "./MultiSelectField";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

const meta: Meta<typeof MultiSelectField> = {
  title: "Form/Multi select field",
  component: MultiSelectField,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof MultiSelectField>;

/** Control types grouped by the kind of mitigation. */
const groupedData = [
  {
    group: "Design",
    items: [
      { value: "elimination", label: "Eliminate the hazard" },
      { value: "technical", label: "Technical control" },
    ],
  },
  {
    group: "Process",
    items: [
      { value: "warning", label: "Warning or alert" },
      { value: "procedural", label: "Procedural control" },
    ],
  },
];

const staffData = [
  { value: "1", label: "Dr Fenwick" },
  { value: "2", label: "Nurse Adams" },
  { value: "3", label: "Dr Patel" },
  { value: "4", label: "Dr Okonkwo" },
  { value: "5", label: "Nurse Williams" },
  { value: "6", label: "Dr Chen" },
  { value: "7", label: "Dr Fernandez" },
  { value: "8", label: "Nurse Taylor" },
  { value: "9", label: "Dr Nowak" },
  { value: "10", label: "Nurse Brown" },
  { value: "11", label: "Dr Singh" },
  { value: "12", label: "Nurse O'Brien" },
  { value: "13", label: "Dr Takahashi" },
  { value: "14", label: "Nurse Clarke" },
  { value: "15", label: "Dr Abrams" },
  { value: "16", label: "Nurse Kowalski" },
  { value: "17", label: "Dr Mensah" },
  { value: "18", label: "Nurse Reid" },
  { value: "19", label: "Dr Johansson" },
  { value: "20", label: "Nurse Kapoor" },
];

export const Default: Story = {
  args: {
    label: "Participants",
    placeholder: "Add staff to this conversation",
    data: staffData,
  },
};

export const WithDescription: Story = {
  args: {
    label: "Participants",
    description: "Select staff members to include in this conversation",
    placeholder: "Add staff to this conversation",
    data: staffData,
  },
};

export const Required: Story = {
  args: {
    label: "Participants",
    placeholder: "Add staff to this conversation",
    data: staffData,
    required: true,
  },
};

export const Searchable: Story = {
  args: {
    label: "Participants",
    placeholder: "Search staff…",
    data: staffData,
    searchable: true,
  },
};

const mixedLengthData = [
  { value: "1", label: "Dr Li" },
  { value: "2", label: "Nurse Adams" },
  { value: "3", label: "Dr Alexander Richardson-Pemberton" },
  { value: "4", label: "Dr Wu" },
  { value: "5", label: "Nurse Jacqueline Worthington-Smythe" },
  { value: "6", label: "Dr Fernandez" },
  { value: "7", label: "Nurse K" },
  { value: "8", label: "Dr Christopher Montgomery-Hamilton" },
  { value: "9", label: "Dr Ay" },
  { value: "10", label: "Nurse Patricia Elizabeth Okonkwo-Robertson" },
  { value: "11", label: "Dr Patel" },
  { value: "12", label: "Nurse Brown" },
  { value: "13", label: "Dr Bartholomew Henderson-Warner" },
  { value: "14", label: "Dr Jo" },
  { value: "15", label: "Nurse Williams" },
];

/** Each pill is as wide as its name and its remove button, with no empty band after them. */
export const ManySelected: Story = {
  args: {
    label: "Participants",
    placeholder: "Add staff to this conversation",
    data: mixedLengthData,
    defaultValue: mixedLengthData.map((s) => s.value),
  },
  play: async ({ canvasElement }) => {
    const pills = canvasElement.querySelectorAll<HTMLElement>(".mantine-Pill-root");
    await expect(pills.length).toBe(mixedLengthData.length);

    for (const pill of pills) {
      const label = pill.querySelector(".mantine-Pill-label");
      const remove = pill.querySelector(".mantine-Pill-remove");
      if (!label || !remove) throw new Error("Each pill has a name and a remove button");
      const content =
        label.getBoundingClientRect().width + remove.getBoundingClientRect().width;

      // The pill's padding is under 24 pixels; the empty band was about 290.
      await expect(pill.getBoundingClientRect().width).toBeLessThan(content + 40);
    }
  },
};

const longHazards = [
  "HAZ-001 - Delayed discharge summary omits critical medication changes",
  "HAZ-002 - An incomplete safety case is presented as complete",
];

/** Wrapping must not turn a long selected value into a one-character column. */
export const LongHazardLabels: Story = {
  args: { label: "Related hazards", data: longHazards, defaultValue: longHazards },
  render: (args) => (
    <Stack maw={320}>
      <MultiSelectField {...args} />
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const label = within(canvasElement).getByText(longHazards[0]!);
    const bounds = label.getBoundingClientRect();
    await expect(bounds.width).toBeGreaterThan(120);
    await expect(bounds.height).toBeLessThan(150);
    await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth + 1);
  },
};

export const DisabledLongHazardLabels: Story = {
  ...LongHazardLabels,
  args: { ...LongHazardLabels.args, disabled: true },
};

export const Disabled: Story = {
  args: {
    label: "Participants",
    data: [
      { value: "1", label: "Dr Fenwick" },
      { value: "2", label: "Nurse Adams" },
      { value: "3", label: "Dr Patel" },
    ],
    value: ["1", "2", "3"],
    disabled: true,
  },
};

export const ReadOnly: Story = {
  args: {
    label: "Related hazards",
    data: longHazards,
    defaultValue: [longHazards[0]!],
    readOnly: true,
    onChange: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox", { name: "Related hazards" });
    await userEvent.click(canvas.getByText(longHazards[0]!));
    await userEvent.click(canvas.getByText("Related hazards", { selector: "label" }));
    await userEvent.keyboard("{ArrowDown}{Enter}{Backspace}");
    await expect(input).not.toBeDisabled();
    await expect(input).toHaveAttribute("aria-readonly", "true");
    await expect(input).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.getByText(longHazards[0]!)).toBeVisible();
    await expect(within(canvasElement.ownerDocument.body).queryByRole("listbox")).toBeNull();
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

export const ReadOnlySearchable: Story = {
  ...ReadOnly,
  args: { ...ReadOnly.args, searchable: true },
};

export const WithError: Story = {
  args: {
    label: "Participants",
    placeholder: "Add staff to this conversation",
    data: staffData,
    error: "At least one participant is required",
  },
};

/**
 * An Other that shows a field for typed names closes the list when it is
 * chosen, through `closesOn`, so the new field is in view at once.
 */
export const ClosesOnOther: Story = {
  args: {
    label: "Attendees",
    description: "Choose Other to name anyone who is not a member.",
    data: [...staffData.slice(0, 4), { value: "other", label: "Other" }],
    closesOn: ["other"],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The list opens in a portal, outside the story's own element.
    const page = within(canvasElement.ownerDocument.body);

    await userEvent.click(canvas.getByText("Attendees", { selector: "label" }));
    await userEvent.click(await page.findByRole("option", { name: "Other" }));

    await waitFor(() => expect(page.queryByRole("listbox")).toBeNull());
    await expect(canvas.getByRole("button", { name: "Remove Other" })).toBeVisible();
  },
};

export const DarkMode: Story = {
  ...WithDescription,
  globals: { colorScheme: "dark" },
  render: (args) => (
    <Stack gap="xl">
      <BaseCard>
        <MultiSelectField {...args} required />
      </BaseCard>
      <MultiSelectField {...args} required />
      <BaseCard>
        <MultiSelectField
          label="Participants - disabled"
          data={[
            { value: "1", label: "Dr Fenwick" },
            { value: "2", label: "Nurse Adams" },
            { value: "3", label: "Dr Patel" },
          ]}
          value={["1", "2", "3"]}
          disabled
        />
      </BaseCard>
      <BaseCard>
        <MultiSelectField
          label="Participants - error"
          placeholder="Add staff to this conversation"
          data={staffData}
          error="At least one participant is required"
        />
      </BaseCard>
    </Stack>
  ),
};

/**
 * Groups, with the dropdown open: each heading is a divider, centred and
 * navy between two rules at the options' own size, so it cannot be
 * mistaken for an option.
 */
export const Grouped: Story = {
  args: {
    label: "Control types",
    placeholder: "Choose control types",
    data: groupedData,
    defaultDropdownOpened: true,
    // Tall enough to show every group without scrolling. At Mantine's
    // default 250px the list scrolls, and axe flags a scroll region with
    // no focusable content (scrollable-region-focusable), though the
    // arrow keys drive it through the combobox.
    maxDropdownHeight: 400,
  },
};

/** The same in dark mode, where the heading turns pale navy. */
export const GroupedDarkMode: Story = {
  ...Grouped,
  globals: { colorScheme: "dark" },
};
