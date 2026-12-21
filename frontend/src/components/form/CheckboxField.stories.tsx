import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack, Typography } from "@mantine/core";
import { useState } from "react";
import { expect, within } from "storybook/test";
import CheckboxField from "./CheckboxField";
import { StoryNote } from "@/stories/variants";

const meta: Meta<typeof CheckboxField> = {
  title: "Form/Checkbox field",
  component: CheckboxField,
  parameters: { layout: "padded" },
};

export default meta;
type Story = StoryObj<typeof CheckboxField>;

const DECLARATION =
  "I confirm that I have reviewed the evidence shown above and recorded " +
  "the reasons for this draft assessment. This acknowledgement does not " +
  "approve deployment or verify my competence.";

export const Default: Story = {
  args: {
    label: "I confirm this declaration",
  },
};

export const WithDescription: Story = {
  args: {
    label: "I confirm this declaration",
    description: "The wording being agreed to belongs on screen, in full.",
  },
};

export const Required: Story = {
  args: {
    label: "I confirm this declaration",
    required: true,
  },
};

export const WithError: Story = {
  args: {
    label: "I confirm this declaration",
    error: "You must confirm the declaration before signing",
    required: true,
  },
};

export const Disabled: Story = {
  args: {
    label: "I confirm this declaration",
    checked: true,
    disabled: true,
  },
};

/**
 * A deliberate acknowledgement, distinct from clinical approval.
 */
export const AsAnAttestation: Story = {
  render: function AsAnAttestationStory() {
    const [confirmed, setConfirmed] = useState(false);

    return (
      <Stack gap="sm" maw="40rem">
        <CheckboxField
          label="I confirm this declaration"
          description={DECLARATION}
          checked={confirmed}
          onChange={(event) => setConfirmed(event.currentTarget.checked)}
          required
        />
        <StoryNote>
          Illustrative wording only. The box starts unticked. A deliberate tick records an
          acknowledgement; it does not verify competence or approve a safety case.
        </StoryNote>
      </Stack>
    );
  },
};

/**
 * Ticked inside written text, as in an unlocked part of a narrative.
 * Mantine's `Typography`, which the editor's text sits in, takes the
 * bottom margin off every last child, the tick among them. The tick
 * stays centred in its box all the same.
 */
export const TickedInsideWrittenText: Story = {
  render: () => (
    <Stack gap="sm">
      <Typography>
        <CheckboxField label="I have checked this part" checked onChange={() => undefined} />
      </Typography>
      <StoryNote>The tick sits in the middle of its box.</StoryNote>
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole("checkbox", {
      name: "I have checked this part",
    });
    const inner = box.parentElement;
    const tick = inner?.querySelector("svg");

    await expect(tick).toBeTruthy();

    const outside = inner?.getBoundingClientRect();
    const inside = tick?.getBoundingClientRect();
    const above = (inside?.top ?? 0) - (outside?.top ?? 0);
    const below = (outside?.bottom ?? 0) - (inside?.bottom ?? 0);

    await expect(Math.abs(above - below)).toBeLessThan(1);
  },
};
