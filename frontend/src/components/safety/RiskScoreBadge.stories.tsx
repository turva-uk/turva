/**
 * RiskScoreBadge Storybook Stories
 */

import { Group, Stack } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import RiskScoreBadge from "./RiskScoreBadge";
import { Subheading } from "@/components/typography";
import { StoryNote, VariantRow, VariantStack } from "@/stories/variants";
import { assessment } from "@/test/safetyFile";

const meta: Meta<typeof RiskScoreBadge> = {
  title: "Safety/Risk score badge",
  component: RiskScoreBadge,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <VariantStack>
        <Story />
        <StoryNote>
          Fictional assessment values, checked against the server's matrix. A displayed level is
          not clinical approval.
        </StoryNote>
      </VariantStack>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof RiskScoreBadge>;

export const Default: Story = {
  args: { assessment: assessment(4, 3) },
};

/** The five levels, one fictional assessment each, with what each means. */
const LEVELS = [
  { label: "1: acceptable", severity: 1, likelihood: 1 },
  { label: "2: acceptable if cost of reduction exceeds benefit", severity: 3, likelihood: 1 },
  { label: "3: undesirable", severity: 3, likelihood: 3 },
  { label: "4: reduce before go-live", severity: 4, likelihood: 3 },
  { label: "5: reduce before go-live", severity: 5, likelihood: 5 },
] as const;

/** Each set of risk colours, by its `data-risk-colours` value, as a reviewer names it. */
const SETS = [
  { set: "colour-blind", title: "Colour-blind friendly set, the default" },
  { set: "nhs", title: "NHS set, with RISK_COLOURS=nhs" },
] as const;

/**
 * Every level in both sets of risk colours, side by side. Each column draws
 * its own set, whatever the toolbar chooses. No level carries a border.
 */
export const AllLevels: Story = {
  render: () => (
    <Group align="flex-start" gap="xl">
      {SETS.map(({ set, title }) => (
        <Stack key={set} gap="xl" data-risk-colours={set}>
          <Subheading>{title}</Subheading>
          {LEVELS.map(({ label, severity, likelihood }) => (
            <VariantRow key={label} label={label}>
              <RiskScoreBadge assessment={assessment(severity, likelihood)} />
            </VariantRow>
          ))}
        </Stack>
      ))}
    </Group>
  ),
  play: async ({ canvasElement }) => {
    // In a real browser, for each set: every badge is the same size, so a
    // column of them never jumps, and none draws a border.
    const badgesIn = (set: string): HTMLElement[] => {
      const column = canvasElement.querySelector<HTMLElement>(`[data-risk-colours="${set}"]`);
      if (!column) throw new Error(`No ${set} column`);

      return [1, 2, 3, 4, 5].map((level) => {
        const pair = within(column).getByRole("img", {
          name: new RegExp(`^Risk level ${level},`),
        });
        const badge = pair.querySelector<HTMLElement>(".mantine-Badge-root");
        if (!badge) throw new Error(`No level ${level} badge in the ${set} column`);

        return badge;
      });
    };

    for (const { set } of SETS) {
      const badges = badgesIn(set);
      // The digits differ in width, so compare each badge's height, and its
      // width less its number's: that is its padding.
      const sizes = badges.map((badge) => {
        const box = badge.getBoundingClientRect();
        const label = badge.querySelector(".mantine-Badge-label")?.getBoundingClientRect();

        return `${box.width - (label?.width ?? 0)}x${box.height}`;
      });
      const shadows = badges.map((badge) => getComputedStyle(badge).boxShadow !== "none");

      await expect(new Set(sizes).size).toBe(1);
      await expect(shadows).toEqual([false, false, false, false, false]);
    }

    // The two sets really differ: level 1 is sage green in one and mint
    // green in the other, so a set that failed to apply would show here.
    const fills = SETS.map(({ set }) => {
      const [levelOne] = badgesIn(set);

      return levelOne ? getComputedStyle(levelOne).backgroundColor : "";
    });
    await expect(fills).toEqual(["rgb(100, 150, 111)", "rgb(158, 254, 181)"]);
  },
};

/** With the scores in front, as the hazard log shows them: "S4 L3", then the level. */
export const WithScores: Story = {
  render: () => (
    <VariantStack>
      <RiskScoreBadge assessment={assessment(4, 3)} withScores />
      <RiskScoreBadge assessment={assessment(4, 1)} withScores />
    </VariantStack>
  ),
};

export const DarkMode: Story = {
  ...AllLevels,
  globals: { colorScheme: "dark" },
};

export const UnsupportedAssessment: Story = {
  args: { assessment: { ...assessment(4, 1), risk_level: 0 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("Risk assessment unavailable");
    await expect(canvas.queryByRole("img")).toBeNull();
  },
};
