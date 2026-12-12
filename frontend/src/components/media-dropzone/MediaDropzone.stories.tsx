/**
 * MediaDropzone Stories
 *
 * A box to drop one file on. Every caller names the file types it
 * allows, as there is no default: the supplier documents upload allows a
 * Word document or a PDF. The type is checked in the browser before a
 * byte is uploaded, and again by the server from the file itself.
 */
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@mantine/core";
import DataTable, { type Column } from "@/components/tables/DataTable";
import MediaDropzone, { type MediaDropzoneProps } from "./MediaDropzone";
import { StoryNote } from "@/stories/variants";

const meta: Meta<typeof MediaDropzone> = {
  title: "Form/Media dropzone",
  component: MediaDropzone,
  parameters: {
    layout: "padded",
  },
  // The supplier documents upload's settings, which every story starts
  // from. There is no default list in the component itself.
  args: {
    onDrop: () => {},
    accept: [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/pdf",
    ],
    label: "Drop a Word document or PDF, or click to browse",
  },
};

export default meta;

type Story = StoryObj<typeof MediaDropzone>;

interface SupplierDocument {
  id: string;
  supplier: string;
}

const waiting: SupplierDocument[] = [
  { id: "records", supplier: "Example Supplier Ltd (fictional)" },
  { id: "results", supplier: "Fictional Results Systems" },
];

/** The box on its own, then in a table row, one per document still to upload. */
function OnItsOwnAndInATable({ args, note }: { args: MediaDropzoneProps; note?: string }) {
  const columns: Column<SupplierDocument>[] = [
    { header: "Supplier", render: (document) => document.supplier },
    { header: "Safety case", render: () => <MediaDropzone {...args} /> },
  ];

  return (
    <Stack gap="lg">
      <Stack gap="sm">
        <StoryNote>Neat drop zone button</StoryNote>
        <MediaDropzone {...args} />
        {note && <StoryNote>{note}</StoryNote>}
      </Stack>
      <Stack gap="sm">
        <StoryNote>Drop zone inside a table</StoryNote>
        <DataTable data={waiting} columns={columns} getRowKey={(document) => document.id} />
      </Stack>
    </Stack>
  );
}

export const Default: Story = {
  render: (args) => <OnItsOwnAndInATable args={args} />,
};

export const Disabled: Story = {
  args: { disabled: true },
  render: (args) => (
    <OnItsOwnAndInATable args={args} note="While another upload is in flight." />
  ),
};

/** On the dark theme: a lighter purple fill, so it shows on cards and striped rows. */
export const DarkMode: Story = {
  ...Default,
  globals: { colorScheme: "dark" },
};
