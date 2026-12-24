/**
 * FormStatus Storybook Stories
 *
 * Demonstrates the FormStatus component in all variants,
 * using prop-driven mode (no Form context required).
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Stack } from "@mantine/core";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { StoryNote } from "@/stories/variants";
import FormStatus from "./FormStatus";

const meta: Meta<typeof FormStatus> = {
  title: "Form/Form status",
  component: FormStatus,
  parameters: {
    layout: "padded",
  },
};

export default meta;
type Story = StoryObj<typeof FormStatus>;

/**
 * All variants side by side
 */
export const AllVariants: Story = {
  render: () => (
    <Stack gap="lg">
      <Stack gap="xs">
        <StoryNote>success</StoryNote>
        <FormStatus
          variant="success"
          title="Settings saved"
          description="Your changes have been applied."
        />
      </Stack>
      <Stack gap="xs">
        <StoryNote>error</StoryNote>
        <FormStatus
          variant="error"
          title="Outcome not confirmed"
          description="Turva could not confirm the outcome. Your entries are still here. Check whether the change took effect before trying again."
        />
      </Stack>
      <Stack gap="xs">
        <StoryNote>partial_success</StoryNote>
        <FormStatus
          variant="partial_success"
          title="Partially saved"
          description="Hazard saved. The safety file has not been signed off yet."
        />
      </Stack>
      <Stack gap="xs">
        <StoryNote>timeout</StoryNote>
        <FormStatus
          variant="timeout"
          title="Request timed out"
          description="Turva has not confirmed the outcome. Your entries are still here. The request may have saved; wait for it to finish and check the recorded version before retrying."
        />
      </Stack>
      <Stack gap="xs">
        <StoryNote>validation_error</StoryNote>
        <FormStatus
          variant="validation_error"
          title="Please check the highlighted fields"
          description="2 fields need attention."
        />
      </Stack>
    </Stack>
  ),
};

/**
 * A refused save that kept the draft, as when somebody else saved first.
 * `retainsDraft` adds the last sentence. A failure card also takes focus
 * when it appears.
 */
export const DraftKept: Story = {
  render: () => (
    <Stack gap="xs">
      <FormStatus
        variant="error"
        title="Could not save"
        description="Somebody saved this hazard after you opened it."
        retainsDraft
      />
      <StoryNote>error, with retainsDraft</StoryNote>
    </Stack>
  ),
};

/**
 * Dark mode
 */
/** A refused save, with a button that opens the latest version in a new tab. */
export const WithAnAction: Story = {
  render: () => (
    <FormStatus
      variant="error"
      title="Could not save the mitigation"
      description="This safety file changed after you opened it. Nothing was saved."
      retainsDraft
      action={{
        label: "Open latest version",
        href: "/safety-files/demo/mitigations/MIT-001",
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const alert = within(canvasElement).getByRole("alert");
    const link = within(alert).getByRole("link", {
      name: "Open latest version (opens in a new tab)",
    });
    await expect(link).toHaveAttribute("target", "_blank");

    // White, with its words in the error's red, so it stands out on the card.
    const button = getComputedStyle(link);
    await expect(button.backgroundColor).toBe("rgb(255, 255, 255)");
    await expect(button.color).toBe("rgb(201, 42, 42)");

    // The error takes focus, and the next Tab reaches the button, whose
    // focus ring is white so it shows on the red.
    await userEvent.tab();
    await expect(link).toHaveFocus();
    // With reduced motion, every property takes a 0.01ms transition, so
    // the ring's colour settles a moment after the focus moves.
    await waitFor(() => expect(getComputedStyle(link).outlineColor).toBe("rgb(255, 255, 255)"));
  },
};

/**
 * In a phone's width, the button's words and the description wrap inside
 * the card rather than running past its edge, where they would be cut off.
 */
export const NarrowWithAnAction: Story = {
  render: () => (
    <Box maw="20rem" data-testid="narrow">
      <FormStatus
        variant="partial_success"
        title="A newer version was saved while you are editing"
        description="Dr Anita Patel saved the hazard. Your changes are still here, and none of theirs have been put into them."
        action={{
          label: "Open the latest version",
          href: "/safety-files/demo/hazards/HAZ-001",
        }}
        onDismiss={() => undefined}
        stayPut
      />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const narrow = within(canvasElement).getByTestId("narrow");
    const link = within(narrow).getByRole("link", { name: /Open the latest version/ });
    const edge = narrow.getBoundingClientRect().right;

    await expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);
    await expect(link.getBoundingClientRect().right).toBeLessThanOrEqual(edge);
  },
};

export const DarkMode: Story = {
  ...AllVariants,
  globals: { colorScheme: "dark" },
};
