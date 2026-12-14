/**
 * SupplierScores Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import SupplierScores from "./SupplierScores";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXTRACTION,
  SAMPLE_TWO_SCORE_PAIRS,
  samplePreview,
} from "@/test/safetyFile";

/** The sample table with the supplier's own risk column after the scores. */
const WITH_RISK = [...SAMPLE_EXTRACTION.table.headers, "Risk"];

const meta: Meta<typeof SupplierScores> = {
  title: "Safety/Supplier scores",
  component: SupplierScores,
  parameters: { layout: "padded" },
  args: {
    item: { ...SAMPLE_CANDIDATE, cells: [...SAMPLE_CANDIDATE.cells, "Medium"] },
    headers: WITH_RISK,
    columnMap: SAMPLE_EXTRACTION.column_map,
    previewAssessment: samplePreview,
  },
};

export default meta;
type Story = StoryObj<typeof SupplierScores>;

export const WithTheSuppliersRisk: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const overall = canvas.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`);
    await expect(await within(overall).findByText("2")).toBeVisible();
    await expect(canvas.getByText("Medium")).toBeVisible();
    await expect(canvas.queryByRole("combobox")).toBeNull();
  },
};

export const NoRiskColumn: Story = {
  args: {
    item: SAMPLE_CANDIDATE,
    headers: SAMPLE_EXTRACTION.table.headers,
  },
};

export const ScoredTwice: Story = {
  args: {
    item: SAMPLE_TWO_SCORE_PAIRS.candidate,
    headers: SAMPLE_TWO_SCORE_PAIRS.headers,
    columnMap: SAMPLE_TWO_SCORE_PAIRS.columnMap,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("supplier-risk-column")).toHaveTextContent(
      /Residual risk Risk/,
    );
  },
};

export const ScoreNotRead: Story = {
  args: {
    item: {
      ...SAMPLE_CANDIDATE,
      cells: [...SAMPLE_CANDIDATE.cells, "High"],
      supplier_assessment: { severity: null, likelihood: 1 },
      problems: ["severity_not_integer"],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The same badges as the reading pages: the score, and the overall risk.
    await expect(canvas.getByTestId("supplier-score-severity")).toHaveTextContent(
      /^Severity:\s*Cannot read$/,
    );
    await expect(
      await canvas.findByRole("img", {
        name: /^Cannot read\. The overall risk is worked out only from/,
      }),
    ).toBeVisible();
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

export const LevelLoading: Story = {
  args: { previewAssessment: () => new Promise(() => undefined) },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
