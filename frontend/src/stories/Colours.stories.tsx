/**
 * Foundations/Colours
 *
 * The colours the shared components draw from: Turva's two brand scales,
 * the status colours, the badge colours that carry a meaning and the text
 * colours. Switch the toolbar's colour scheme to see the ones that change
 * in dark mode.
 *
 * The Badges story draws the real score and risk level badges, and reads
 * each hex from the theme, so it cannot drift from what a page shows.
 */

import { Box, Group, Stack } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ScoreBadge } from "@/components/safety/ExtractionItem";
import { NotScoredBadge } from "@/components/safety/HazardScores";
import RiskScoreBadge from "@/components/safety/RiskScoreBadge";
import { riskLevelColour } from "@/components/safety/riskLevelColour";
import { BodyText, Heading } from "@/components/typography";
import type { RiskScore } from "@/lib/safety";
import { StoryNote } from "@/stories/variants";
import { assessment } from "@/test/safetyFile";
import {
  statusColours,
  statusTextColour,
  textColours,
  type StatusColourName,
} from "@/styles/semanticColours";
import { primaryScale, secondaryScale, statusColourValues } from "@/theme";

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

/** The name a person would give each risk level colour. */
const RISK_COLOUR_NAMES = { success: "Teal", warning: "Cyan", alert: "Red" } as const;

/**
 * One sample assessment for each risk level, from the shared sample
 * matrix, with what the level means for go-live.
 */
const RISK_LEVELS: {
  level: RiskScore;
  severity: RiskScore;
  likelihood: RiskScore;
  meaning: string;
}[] = [
  { level: 1, severity: 1, likelihood: 1, meaning: "is acceptable" },
  { level: 2, severity: 3, likelihood: 1, meaning: "is acceptable" },
  { level: 3, severity: 5, likelihood: 1, meaning: "is undesirable" },
  { level: 4, severity: 5, likelihood: 2, meaning: "must be reduced before go-live" },
  { level: 5, severity: 5, likelihood: 3, meaning: "must be reduced before go-live" },
];

/** The colour's name and hex for a risk level, as its badge draws it. */
function riskColourNote(level: RiskScore): string {
  const colour = riskLevelColour(level);

  return `${RISK_COLOUR_NAMES[colour]}, ${statusColourValues[colour]}`;
}

/**
 * The badge colours that carry a meaning: the score purple and the five
 * risk levels. A new badge must not borrow a risk level's colour for a
 * number, or it can be read as a level.
 */
export const Badges: Story = {
  render: () => (
    <Stack gap="xl">
      <Stack gap="xs">
        <Heading>Scores</Heading>
        <Group gap="md">
          <ScoreBadge>4</ScoreBadge>
          <NotScoredBadge />
        </Group>
        <StoryNote mt={0}>
          Purple, {primaryScale[6]} in light mode and {primaryScale[7]} in dark: a severity, a
          likelihood, or a score not given yet. Purple is no risk level&apos;s colour, so a
          score cannot be read as a level.
        </StoryNote>
      </Stack>
      <Stack gap="xs">
        <Heading>Risk levels</Heading>
        {RISK_LEVELS.map(({ level, severity, likelihood, meaning }) => (
          <Stack key={level} gap={0}>
            <RiskScoreBadge assessment={assessment(severity, likelihood)} />
            <StoryNote mt={0}>
              {riskColourNote(level)}: level {level} {meaning}.
            </StoryNote>
          </Stack>
        ))}
        <StoryNote>
          Teal, cyan and red are shared with status badges, such as a hazard&apos;s Open and
          Closed. A risk level always shows its number and words, never its colour alone, so a
          new badge never puts a number on these three colours.
        </StoryNote>
      </Stack>
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const { level } of RISK_LEVELS) {
      await expect(
        canvas.getByRole("img", { name: new RegExp(`^Risk level ${level},`) }),
      ).toBeInTheDocument();
      await expect(canvas.getByText(new RegExp(`: level ${level} `))).toHaveTextContent(
        riskColourNote(level),
      );
    }

    await expect(canvas.getByText("Not scored")).toBeInTheDocument();
    await expect(canvas.getByText(new RegExp(primaryScale[6]))).toHaveTextContent(
      primaryScale[7],
    );
  },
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
