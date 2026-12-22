/**
 * Not yet in Turva's API: mitigation assignments.
 *
 * AssignmentEvidenceForm Storybook Stories
 */

import { Stack } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { useProblemsStatus } from "@/components/form/Form";
import { PageHeader } from "@/components/typography";

import { aheadOfTheApi } from "@/stories/aheadOfTheApi";
import { expect, fn, userEvent, within } from "storybook/test";
import AssignmentEvidenceForm, {
  type AssignmentEvidenceFormProps,
} from "./AssignmentEvidenceForm";
import { SAMPLE_HEAD, SAMPLE_MY_ASSIGNMENT } from "@/test/safetyFile";

const meta: Meta<typeof AssignmentEvidenceForm> = {
  decorators: [aheadOfTheApi("mitigation assignments")],
  title: "Safety/Assignment evidence form",
  component: AssignmentEvidenceForm,
  parameters: { layout: "padded" },
  args: { assignment: SAMPLE_MY_ASSIGNMENT, onSubmit: fn(), onCancel: fn() },
};

export default meta;
type Story = StoryObj<typeof AssignmentEvidenceForm>;

export const Default: Story = {};

export const NativeSubmission: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.type(
      canvas.getByLabelText("Evidence"),
      "Fictional implementation claim.\nSecond line retained.",
    );
    (canvas.getByRole("form") as HTMLFormElement).requestSubmit();
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);
    await expect(args.onSubmit).toHaveBeenLastCalledWith(
      "proposed",
      "Fictional implementation claim.\nSecond line retained.",
      SAMPLE_HEAD,
    );
  },
};

/** As a page would show the form: the count of problems directly below its title. */
function OnAPage(props: AssignmentEvidenceFormProps) {
  const problems = useProblemsStatus();

  return (
    <Stack gap="lg">
      <PageHeader title="Record your evidence" />
      {problems.status}
      <AssignmentEvidenceForm {...props} onProblems={problems.report} />
    </Stack>
  );
}

/** Implemented with no evidence: the press says, below the title, how many fields need attention. */
export const ProblemsBelowTheTitle: Story = {
  render: (args) => <OnAPage {...args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("combobox", { name: "Status" }));
    await userEvent.click(await body.findByRole("option", { name: "Implemented: in place" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save evidence" }));

    const problems = (
      await canvas.findByText("Please check the highlighted fields")
    ).closest<HTMLElement>('[role="alert"]');
    await expect(problems).toHaveTextContent("1 field needs attention.");
    await expect(problems).toHaveFocus();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

export const VerifiedRecordIsReadOnly: Story = {
  args: {
    assignment: {
      ...SAMPLE_MY_ASSIGNMENT,
      mitigation: {
        ...SAMPLE_MY_ASSIGNMENT.mitigation,
        status: "verified",
        evidence:
          "A fictional recorded verification claim.\nThe member cannot change this judgement.",
      },
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const evidence = canvas.getByLabelText("Evidence");
    await expect(evidence).toHaveAttribute("readonly");
    await expect(evidence).not.toBeDisabled();
    await expect(canvas.getByRole("combobox", { name: "Status" })).toHaveValue("verified");
    await userEvent.click(canvas.getByRole("button", { name: "Save evidence" }));
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

export const Saving: Story = {
  args: { saving: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Evidence")).toHaveAttribute("readonly");
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(args.onCancel).not.toHaveBeenCalled();
  },
};

export const WithError: Story = {
  args: { error: "Somebody else saved this file after you opened it." },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
