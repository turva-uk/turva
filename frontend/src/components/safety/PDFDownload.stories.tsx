/**
 * PDFDownload Storybook Stories
 *
 * Every story passes a stand-in for the download, so none reaches the
 * network or saves a file. Each shows the card on a small page, because
 * the page shows why a download failed, directly below its title.
 */

import { Stack } from "@mantine/core";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { ApiError } from "@/api/client";
import { FormStatus } from "@/components/form/Form";
import { PageHeader } from "@/components/typography";
import { SAMPLE_FILE, SAMPLE_HEAD } from "@/test/safetyFile";

import PDFDownload, { type PDFDownloadProps } from "./PDFDownload";

/** A page with the card on it, showing a failure as the safety file page does. */
function PageWithDownload(props: PDFDownloadProps) {
  const [failure, setFailure] = useState<string | null>(null);

  return (
    <Stack gap="lg">
      <PageHeader title={SAMPLE_FILE.name} />
      {failure && (
        <FormStatus variant="error" title="Could not prepare the PDF" description={failure} />
      )}
      <PDFDownload {...props} onFailure={setFailure} />
    </Stack>
  );
}

const meta: Meta<typeof PDFDownload> = {
  title: "Safety/PDF download",
  component: PDFDownload,
  parameters: { layout: "padded" },
  args: {
    slug: "demo",
    head: SAMPLE_HEAD,
    onFailure: fn(),
    download: () => new Promise<Blob>(() => undefined),
  },
  render: (args) => <PageWithDownload {...args} />,
};

export default meta;
type Story = StoryObj<typeof PDFDownload>;

export const Default: Story = {};

/**
 * The file changed after the page opened, so the server refused to build
 * it. The page says so directly below its title, and the reason is repeated
 * under the card.
 */
export const StaleVersion: Story = {
  args: {
    download: () =>
      Promise.reject(
        new ApiError(409, "This safety file changed after you opened it. Reload it first."),
      ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Download draft safety file (PDF)" }),
    );
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent("changed after you opened");
    await expect(alert.previousElementSibling).toContainElement(
      canvas.getByRole("heading", { level: 1 }),
    );
    // Once in the alert, and again under the card.
    await expect(canvas.getAllByText(/changed after you opened/)).toHaveLength(2);
  },
};

/** Preparing: the stand-in never answers, so the button stays busy. */
export const Preparing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Download draft safety file (PDF)" }),
    );
  },
};

export const DarkMode: Story = {
  globals: { colorScheme: "dark" },
};
