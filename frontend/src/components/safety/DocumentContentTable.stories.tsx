/**
 * DocumentContentTable Storybook Stories
 *
 * Shown through `DocumentNodes`' own stories too, with its rules for what
 * a cell may hold. Here each cell holds only text.
 */

import { Box, Stack } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { BodyText, Heading } from "@/components/typography";
import type { DocumentNode } from "@/lib/safety";
import { StoryNote } from "@/stories/variants";
import { SAMPLE_HAZARDS } from "@/test/safetyFile";

import DocumentContentTable from "./DocumentContentTable";
import type { DocumentTableData } from "./documentTable";

const text = (value: string): DocumentNode[] => [{ type: "text", text: value }];

const HAZARDS: DocumentTableData = {
  headers: ["ID", "Hazard", "Status", "Owner"],
  rows: SAMPLE_HAZARDS.map((hazard) =>
    [hazard.id, hazard.title, hazard.status, hazard.owner].map(text),
  ),
  targets: null,
};

const OPENING: DocumentTableData = {
  ...HAZARDS,
  targets: SAMPLE_HAZARDS.map(({ id }) => ({ fragment: id.toLowerCase(), label: id })),
};

const meta: Meta<typeof DocumentContentTable> = {
  title: "Safety/Document content table",
  component: DocumentContentTable,
  parameters: { layout: "padded" },
  args: {
    table: HAZARDS,
    label: "Hazards",
    renderNodes: (nodes) => nodes.map((node) => (node.type === "text" ? node.text : null)),
  },
};

export default meta;
type Story = StoryObj<typeof DocumentContentTable>;

/** A table with headings. */
export const Default: Story = {};

/** Each row opens its section of the document, which takes the focus. */
export const RowsOpenSections: Story = {
  args: { table: OPENING },
  render: (args) => (
    <>
      <DocumentContentTable {...args} />
      <StoryNote>Choose a row to open its hazard below.</StoryNote>
      <Stack gap="lg" mt="lg">
        {SAMPLE_HAZARDS.map((hazard) => (
          <Box
            key={hazard.id}
            id={`doc-${hazard.id.toLowerCase()}`}
            data-testid={`section-${hazard.id}`}
          >
            <Heading>
              {hazard.id}: {hazard.title}
            </Heading>
            <BodyText>{hazard.cause}</BodyText>
          </Box>
        ))}
      </Stack>
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const { id } of SAMPLE_HAZARDS) {
      await userEvent.click(canvas.getByRole("button", { name: id }));
      await expect(canvas.getByTestId(`section-${id}`)).toHaveFocus();
    }
  },
};

/** Labels and values, with no headings. */
export const LabelsAndValues: Story = {
  args: {
    label: "Status",
    table: {
      headers: null,
      rows: [
        [text("Deploying organisation"), text("Riverbank Health Federation")],
        [text("Safety file status"), text("Draft - not yet approved")],
      ],
      targets: null,
    },
  },
};

/** On a phone, a table with headings becomes cards. */
export const Narrow: Story = {
  args: { table: OPENING },
  render: (args) => (
    <Box maw={358}>
      <DocumentContentTable {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(canvas.getByRole("button", { name: SAMPLE_HAZARDS[0]?.id })).toBeVisible();
  },
};

/** On a phone, labels and values stay side by side. */
export const NarrowLabelsAndValues: Story = {
  ...LabelsAndValues,
  render: Narrow.render,
  play: async ({ canvasElement }) => {
    const table = within(canvasElement).getByRole("table", { name: "Status" });
    await expect(table.querySelector("thead")).toBeNull();
    await expect(table.scrollWidth).toBeLessThanOrEqual(358);
  },
};

/** Rows that open their sections, in dark mode. */
export const DarkMode: Story = {
  args: { table: OPENING },
  globals: { colorScheme: "dark" },
};
