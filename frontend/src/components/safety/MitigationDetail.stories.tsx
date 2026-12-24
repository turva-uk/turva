/**
 * MitigationDetail Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { Stack } from "@mantine/core";
import { StoryNote } from "@/stories/variants";
import MitigationDetail from "./MitigationDetail";
import { FLAGGING_MITIGATION, NO_NARRATIVE_READING, SAMPLE_HAZARDS } from "@/test/safetyFile";

const meta: Meta<typeof MitigationDetail> = {
  title: "Safety/Mitigation detail",
  component: MitigationDetail,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <Stack>
        <Story />
        <StoryNote>
          Fictional recorded evidence for interface testing. These sample claims have not been
          clinically assessed or approved.
        </StoryNote>
      </Stack>
    ),
  ],
  args: {
    mitigation: FLAGGING_MITIGATION,
    narrative: NO_NARRATIVE_READING,
    slug: "bp-at-home",
    hazards: SAMPLE_HAZARDS,
    ownerName: "Joseph Okafor",
    version: "2",
    reference: "4f2a9c1be07d6a3358f1c0b2d94e7a6f1b8c3d50",
    onSelectHazard: fn(),
  },
};

export default meta;
type Story = StoryObj<typeof MitigationDetail>;

export const Implemented: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "HAZ-001" }));
    await expect(args.onSelectHazard).toHaveBeenCalledTimes(1);
  },
};

/** With a narrative, drawn from the server's reading of the Markdown that was saved. */
export const WithNarrative: Story = {
  args: {
    mitigation: {
      ...FLAGGING_MITIGATION,
      body: "## How it was verified\n\nReplayed the pilot's readings against the threshold.",
    },
    narrative: {
      available: true,
      unsupported: 0,
      blocks: [
        {
          type: "element",
          tag: "h2",
          attrs: { id: "how-it-was-verified" },
          children: [{ type: "text", text: "How it was verified" }],
        },
        {
          type: "element",
          tag: "p",
          children: [
            { type: "text", text: "Replayed the pilot's readings against the threshold." },
          ],
        },
      ],
    },
  },
};

/** A proposed control with no evidence yet, linked to nothing. */
export const Proposed: Story = {
  args: {
    mitigation: {
      ...FLAGGING_MITIGATION,
      status: "proposed",
      evidence: "",
      hazards: [],
    },
  },
};

/** A linked hazard whose details were not supplied says so, rather than vanishing. */
export const LinkedHazardMissing: Story = {
  args: { mitigation: { ...FLAGGING_MITIGATION, hazards: ["HAZ-001", "HAZ-099"] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("HAZ-099");
  },
};

/**
 * A member given this mitigation alone sees the hazards named, never called
 * missing, and the evidence as the evidence on record.
 */
export const AsAMember: Story = {
  args: {
    hazards: [],
    hazardsWithheld: true,
    evidenceHeading: "Evidence on record",
    evidenceNote:
      "What the safety file holds for MIT-001 now. Evidence you send replaces it once a CSO verifies it.",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("alert")).toBeNull();
    await expect(canvas.getByText(/^Recorded against HAZ-/)).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Evidence on record" })).toBeVisible();
  },
};

export const DarkMode: Story = {
  args: WithNarrative.args,
  globals: { colorScheme: "dark" },
};
