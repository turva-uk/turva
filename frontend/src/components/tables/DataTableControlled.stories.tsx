/**
 * DataTableControlled Stories
 *
 * Demonstrates the controlled table component with integrated
 * search, filter, and pagination.
 */

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Container } from "@mantine/core";
import { expect, fn, within } from "storybook/test";
import ActionCard from "@/components/action-card";
import ExtraButton from "@/components/button/ExtraButton";
import { IconTrianglePlus2 } from "@/components/icons/appIcons";
import { StoryNote } from "@/stories/variants";
import DataTableControlled from "./DataTableControlled";
import type { Column } from "./DataTable";
import {
  hazardFilterData,
  hazardFilterPredicate,
  hazardRows,
  type HazardRow,
} from "@/stories/hazardRows";

const columns: Column<HazardRow>[] = [
  { header: "Hazard", render: (h) => h.id, accessor: (h) => h.id },
  { header: "Title", render: (h) => h.title, accessor: (h) => h.title },
  { header: "Owner", render: (h) => h.owner, accessor: (h) => h.owner },
  { header: "Status", render: (h) => h.status, accessor: (h) => h.status },
  { header: "Risk", render: (h) => h.riskLabel, accessor: (h) => h.riskLabel },
];

const meta: Meta<typeof DataTableControlled> = {
  title: "Tables/DataTable controlled",
  component: DataTableControlled,
  parameters: { layout: "fullscreen" },
};

export default meta;
type Story = StoryObj;

/**
 * Full controls with search, filter, sorting, and pagination.
 */
export const Default: Story = {
  render: () => (
    <Container size="lg" py="md">
      <DataTableControlled
        data={hazardRows}
        columns={columns}
        getRowKey={(h) => h.id}
        pageSize={10}
        filterData={hazardFilterData}
        filterLabel="Filter hazards"
        filterAriaLabel="Filter hazards"
        searchFields={(h) => [h.id, h.title, h.owner, h.status]}
        filterPredicate={hazardFilterPredicate}
      />
    </Container>
  ),
};

/**
 * Search only - no filter dropdown.
 */
export const SearchOnly: Story = {
  render: () => (
    <Container size="lg" py="md">
      <DataTableControlled
        data={hazardRows}
        columns={columns}
        getRowKey={(h) => h.id}
        pageSize={10}
        searchFields={(h) => [h.id, h.title, h.owner, h.status]}
        filterPredicate={() => () => true}
      />
    </Container>
  ),
};

/**
 * The table's own action, in the same row as search and filter. All three
 * icons are the same colour, in light and dark mode.
 */
export const WithAction: Story = {
  render: () => (
    <Container size="lg" py="md">
      <DataTableControlled
        data={hazardRows}
        columns={columns}
        getRowKey={(h) => h.id}
        pageSize={10}
        filterData={hazardFilterData}
        filterLabel="Filter hazards"
        filterAriaLabel="Filter hazards"
        searchFields={(h) => [h.id, h.title, h.owner, h.status]}
        filterPredicate={hazardFilterPredicate}
        action={<ExtraButton aria-label="Add hazard" />}
      />
    </Container>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const colours = ["Add hazard", "Open search", "Filter hazards"].map(
      (name) => getComputedStyle(canvas.getByRole("button", { name })).color,
    );

    await expect(new Set(colours).size).toBe(1);
  },
};

/**
 * Too narrow for the action, search and filter on one line: the row
 * wraps, and every line stays right-aligned.
 */
export const WithActionNarrow: Story = {
  render: () => (
    <Container size="lg" py="md">
      <Box maw={320}>
        <DataTableControlled
          data={hazardRows}
          columns={columns}
          getRowKey={(h) => h.id}
          pageSize={10}
          filterData={hazardFilterData}
          filterLabel="Filter hazards"
          filterAriaLabel="Filter hazards"
          searchFields={(h) => [h.id, h.title, h.owner, h.status]}
          filterPredicate={hazardFilterPredicate}
          action={<ExtraButton aria-label="Add hazard" />}
        />
      </Box>
      <StoryNote>
        Constrained to 320px, as on a phone. Open the search to see the row wrap.
      </StoryNote>
    </Container>
  ),
};

/**
 * A list with nothing in it, for someone who may add: the card takes the
 * place of the table and its bar. A search that matches nothing keeps the
 * table, so it can be cleared.
 */
export const EmptyWithAnAction: Story = {
  render: () => (
    <Container size="lg" py="md">
      <DataTableControlled<HazardRow>
        data={[]}
        columns={columns}
        getRowKey={(h) => h.id}
        searchFields={(h) => [h.id, h.title, h.owner, h.status]}
        action={<ExtraButton aria-label="Add hazard" />}
        emptyMessage="No hazards recorded yet."
        emptyAction={
          <ActionCard
            icon={<IconTrianglePlus2 />}
            title="No hazards recorded yet"
            buttonLabel="Record a hazard"
            onClick={fn()}
          />
        }
      />
    </Container>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("button", { name: "Record a hazard" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Add hazard" })).toBeNull();
  },
};

/**
 * While the rows load, the bar stays, so the table's own action can still
 * be used.
 */
export const LoadingWithAction: Story = {
  render: () => (
    <Container size="lg" py="md">
      <DataTableControlled
        data={[]}
        columns={columns}
        getRowKey={(h) => h.id}
        loading
        searchFields={(h) => [h.id, h.title, h.owner, h.status]}
        action={<ExtraButton aria-label="Add hazard" />}
      />
    </Container>
  ),
};

/**
 * Dark mode variant.
 */
export const DarkMode: Story = {
  render: () => (
    <Container size="lg" py="md">
      <DataTableControlled
        data={hazardRows}
        columns={columns}
        getRowKey={(h) => h.id}
        pageSize={10}
        filterData={hazardFilterData}
        filterLabel="Filter hazards"
        filterAriaLabel="Filter hazards"
        searchFields={(h) => [h.id, h.title, h.owner, h.status]}
        filterPredicate={hazardFilterPredicate}
      />
    </Container>
  ),
  globals: { colorScheme: "dark" },
};
