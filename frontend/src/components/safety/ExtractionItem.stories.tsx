/**
 * ExtractionItem Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";

import ExtractionItem from "./ExtractionItem";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXTRACTION,
  SAMPLE_TWO_SCORE_PAIRS,
  SAMPLE_UNREADABLE,
  SCANNED_EXTRACTION,
  samplePreview,
} from "@/test/safetyFile";

const meta: Meta<typeof ExtractionItem> = {
  title: "Safety/Extraction item",
  component: ExtractionItem,
  parameters: { layout: "padded" },
  args: {
    item: SAMPLE_CANDIDATE,
    headers: SAMPLE_EXTRACTION.table.headers,
    columnMap: SAMPLE_EXTRACTION.column_map,
    previewAssessment: samplePreview,
  },
};

export default meta;
type Story = StoryObj<typeof ExtractionItem>;

export const RowTurvaRead: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const overall = canvas.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`);
    await expect(await within(overall).findByText("2")).toBeVisible();
  },
};

export const ScoredTwice: Story = {
  args: {
    item: SAMPLE_TWO_SCORE_PAIRS.candidate,
    headers: SAMPLE_TWO_SCORE_PAIRS.headers,
    columnMap: SAMPLE_TWO_SCORE_PAIRS.columnMap,
  },
  play: async ({ canvasElement }) => {
    // The scores are the residual pair the column map chose.
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("supplier-score-severity")).toHaveTextContent(/4/);
    await expect(canvas.getByTestId("supplier-score-likelihood")).toHaveTextContent(/1/);
  },
};

export const LongCells: Story = {
  args: {
    item: {
      ...SAMPLE_CANDIDATE,
      cause:
        "A fault in the calculation library.\nIt appears only for gestational ages below 32 weeks.",
      cells: [
        "dGC-49",
        "The API returns an incorrect centile",
        "A fault in the calculation library.\nIt appears only for gestational ages below 32 weeks.",
        "4",
        "1",
      ],
    },
  },
};

export const ScoresNotRead: Story = {
  args: {
    item: { ...SAMPLE_CANDIDATE, supplier_assessment: { severity: null, likelihood: 1 } },
    previewAssessment: fn(samplePreview),
  },
  play: async ({ canvasElement, args }) => {
    await expect(
      within(canvasElement).getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`),
    ).toHaveTextContent(/Cannot read$/);
    await expect(args.previewAssessment).not.toHaveBeenCalled();
  },
};

export const RowTurvaCouldNotRead: Story = {
  args: { item: SAMPLE_UNREADABLE },
};

export const ScannedDocument: Story = {
  args: { item: SCANNED_EXTRACTION.unreadable[0] ?? SAMPLE_UNREADABLE, headers: [] },
};

/** The server could not be asked for the risk level: a red line where the badge would be. */
export const LevelUnavailable: Story = {
  args: { previewAssessment: () => Promise.reject(new Error("offline")) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Risk level unavailable: it could not be worked out just now.",
    );
  },
};

export const LevelLoading: Story = {
  args: { previewAssessment: () => new Promise(() => undefined) },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
