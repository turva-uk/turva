/**
 * Foundations/Colours
 *
 * The colours the shared components draw from: Turva's two brand scales,
 * the status colours and the text colours. Switch the toolbar's colour
 * scheme to see the ones that change in dark mode.
 */

import { Box, Group, Stack } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";

import { BodyText, Heading } from "@/components/typography";
import { StoryNote } from "@/stories/variants";
import {
  statusColours,
  statusTextColour,
  textColours,
  type StatusColourName,
} from "@/styles/semanticColours";
import { primaryScale, secondaryScale } from "@/theme";

const meta: Meta = {
  title: "Foundations/Colours",
};

export default meta;

type Story = StoryObj;

/**
 * One shade of a scale, with its index and hex beneath it. The label sits
 * below the colour, not on it: shade 5 of the purple is under 4.5:1 with
 * both black and white text.
 */
function Swatch({ colour, label }: { colour: string; label: string }) {
  return (
    <Stack gap={4} w={88}>
      <Box h={48} style={{ background: colour }} />
      <StoryNote mt={0}>{label}</StoryNote>
    </Stack>
  );
}

/** A ten-shade scale. */
function Scale({ name, shades }: { name: string; shades: readonly string[] }) {
  return (
    <Stack gap="xs">
      <Heading>{name}</Heading>
      <Group gap={4} align="flex-start">
        {shades.map((shade, index) => (
          <Swatch key={shade} colour={shade} label={`${index} ${shade}`} />
        ))}
      </Group>
      <StoryNote>Shade 6 is the logo colour, and the shade a filled button uses.</StoryNote>
    </Stack>
  );
}

export const Brand: Story = {
  render: () => (
    <Stack gap="xl">
      <Scale name="Primary (purple)" shades={primaryScale} />
      <Scale name="Secondary (yellow)" shades={secondaryScale} />
    </Stack>
  ),
};

export const Status: Story = {
  render: () => (
    <Stack gap="md">
      {(Object.keys(statusColours) as StatusColourName[]).map((name) => (
        // Wraps on a narrow screen, so the swatches keep their width and a
        // name is never broken in the middle.
        <Group key={name} gap="md">
          <Box
            w={160}
            px="sm"
            py={6}
            style={{ background: statusColours[name].bg, color: statusTextColour(name) }}
          >
            <BodyText c="inherit">{name}</BodyText>
          </Box>
          <Box w={120}>
            <BodyText c={statusColours[name].fg}>{name}</BodyText>
          </Box>
          <StoryNote mt={0}>{statusColours[name].usage}</StoryNote>
        </Group>
      ))}
    </Stack>
  ),
};

export const TextColours: Story = {
  name: "Text",
  render: () => (
    <Stack gap="md">
      {Object.entries(textColours).map(([name, colour]) => (
        <Stack key={name} gap={0}>
          <BodyText c={colour.value}>{name}: the quick brown fox</BodyText>
          <StoryNote mt={0}>{colour.usage}</StoryNote>
        </Stack>
      ))}
    </Stack>
  ),
};
