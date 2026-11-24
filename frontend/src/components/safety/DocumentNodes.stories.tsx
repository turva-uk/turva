/**
 * DocumentNodes Storybook Stories
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";
import { expect, within } from "storybook/test";

import type { DocumentNode } from "@/lib/safety";
import { StoryNote } from "@/stories/variants";
import { SAMPLE_DOCUMENT, SAMPLE_DOCUMENT_WITH_GAPS } from "@/test/safetyFile";

import DocumentNodes from "./DocumentNodes";

const meta: Meta<typeof DocumentNodes> = {
  title: "Safety/Document nodes",
  component: DocumentNodes,
  parameters: { layout: "padded" },
  args: { document: SAMPLE_DOCUMENT, slug: "demo" },
};

export default meta;
type Story = StoryObj<typeof DocumentNodes>;

/** Headings, a table, an admonition, links and a reference, with nothing left out. */
export const Document: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "1. System" })).toBeVisible();
    await expect(canvas.queryByRole("note")).toBeNull();
    await expect(canvas.queryByText("Some content is not shown")).toBeNull();
  },
};

/** What Turva leaves out is marked and counted, and HTML stays as text. */
export const ContentNotShown: Story = {
  args: { document: SAMPLE_DOCUMENT_WITH_GAPS },
  render: (args) => (
    <>
      <DocumentNodes {...args} />
      <StoryNote>
        These last two lines are safety examples, not errors. Turva marks where it left out an
        image, and shows HTML as text so that it cannot run.
      </StoryNote>
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("note")).toHaveTextContent("Not shown");
    await expect(canvas.getByText(/stays text\./)).toBeVisible();
    await expect(canvasElement.querySelector("img")).toBeNull();
  },
};

/** A collapsible admonition, and one marked as danger. */
export const Admonitions: Story = {
  args: {
    document: {
      ...SAMPLE_DOCUMENT,
      unsupported: 0,
      blocks: [
        {
          type: "admonition",
          kind: "danger",
          title: "Residual risk requires elimination: HAZ-002",
          collapsible: false,
          children: [
            {
              type: "element",
              tag: "p",
              children: [{ type: "text", text: "Do not go live." }],
            },
          ],
        },
        {
          type: "admonition",
          kind: "note",
          title: "How this was assessed",
          collapsible: true,
          open: true,
          children: [
            {
              type: "element",
              tag: "p",
              children: [{ type: "text", text: "At the pathway walkthrough." }],
            },
          ],
        },
      ],
    },
  },
};

/** One element of a document, holding only text. */
const element = (tag: string, text: string) =>
  ({
    type: "element",
    tag,
    children: [{ type: "text", text }],
  }) satisfies DocumentNode;

/** The text browsers would draw smaller, all at 19px or more. */
export const NoSmallText: Story = {
  args: {
    document: {
      ...SAMPLE_DOCUMENT,
      unsupported: 0,
      blocks: [
        ...["h1", "h2", "h3", "h4", "h5", "h6"].map((tag) => element(tag, `Markdown ${tag}`)),
        {
          type: "element",
          tag: "p",
          children: [
            element("code", "docs/index.md"),
            element("sup", "above"),
            element("sub", "below"),
            {
              type: "external",
              href: "https://digital.nhs.uk/",
              children: [{ type: "text", text: "NHS England Digital" }],
            },
          ],
        },
        { type: "element", tag: "pre", children: [element("code", "A block of code")] },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const withText = [...canvasElement.querySelectorAll("*")].filter((item) =>
      [...item.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
      ),
    );

    await expect(withText.length).toBeGreaterThan(10);
    for (const item of withText) {
      await expect(parseFloat(getComputedStyle(item).fontSize)).toBeGreaterThanOrEqual(19);
    }
  },
};

/** On a phone, a table `DataTable` cannot show exactly scrolls in its own region. */
export const NarrowDocument: Story = {
  args: {
    document: {
      ...SAMPLE_DOCUMENT,
      blocks: [
        ...SAMPLE_DOCUMENT.blocks,
        {
          type: "element",
          tag: "table",
          children: [
            {
              type: "element",
              tag: "tbody",
              children: [
                {
                  type: "element",
                  tag: "tr",
                  children: [
                    { ...element("td", "A cell across two columns"), attrs: { colspan: 2 } },
                    ...["Third", "Fourth", "Fifth"].map((words) => element("td", words)),
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  },
  render: (args) => (
    <Box maw={358} data-testid="narrow-page">
      <DocumentNodes {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = canvas.getByRole("region", { name: "Table, scrolls horizontally" });
    await expect(region.getBoundingClientRect().right).toBeLessThanOrEqual(
      canvas.getByTestId("narrow-page").getBoundingClientRect().right,
    );
    await expect(
      canvas.getByRole("link", { name: /a\.patel@riverbank\.example\.nhs\.uk/ }),
    ).toHaveAttribute("href", "mailto:a.patel@riverbank.example.nhs.uk");
  },
};

/** The server refused a formatted view, so the committed source shows as text. */
export const RefusedFormatting: Story = {
  args: {
    document: {
      ...SAMPLE_DOCUMENT,
      available: false,
      reason: "unsupported-formatting",
      message: "This document uses formatting Turva cannot show safely.",
      source: "# Clinical safety case report\n\n<iframe src=x></iframe>\n\nRecorded text.",
      blocks: [],
    },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("iframe")).toBeNull();
  },
};

export const Empty: Story = {
  args: { document: { ...SAMPLE_DOCUMENT, blocks: [], unsupported: 0 } },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
