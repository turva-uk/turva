import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithRouter } from "@/test/test-utils";
import DataTableControlled from "./DataTableControlled";
import type { Column } from "./DataTable";

interface Item {
  id: number;
  name: string;
  category: string;
}

const items: Item[] = [
  { id: 1, name: "Alpha", category: "Group A" },
  { id: 2, name: "Beta", category: "Group B" },
  { id: 3, name: "Gamma", category: "Group A" },
];

const columns: Column<Item>[] = [
  { header: "Name", render: (r) => r.name },
  { header: "Category", render: (r) => r.category },
];

describe("DataTableControlled", () => {
  it("renders all rows initially", () => {
    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        searchFields={(r) => [r.name, r.category]}
        filterPredicate={() => () => true}
      />,
    );

    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
    expect(screen.getByText("Gamma")).toBeInTheDocument();
  });

  it("filters rows by search query", async () => {
    const user = userEvent.setup();

    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        searchFields={(r) => [r.name, r.category]}
        filterPredicate={() => () => true}
      />,
    );

    // Open search
    await user.click(screen.getByLabelText("Open search"));
    // Type in search
    await user.type(screen.getByLabelText("Search"), "Alpha");

    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.queryByText("Beta")).not.toBeInTheDocument();
    expect(screen.queryByText("Gamma")).not.toBeInTheDocument();
  });

  it("says nothing matches, never the list's empty message, when a search matches nothing", async () => {
    const user = userEvent.setup();

    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        emptyMessage="No items found"
        searchFields={(r) => [r.name, r.category]}
        filterPredicate={() => () => true}
      />,
    );

    await user.click(screen.getByLabelText("Open search"));
    await user.type(screen.getByLabelText("Search"), "zzz");

    expect(screen.getByText("Nothing matches your search or filter.")).toBeInTheDocument();
    // The list is not empty, so its empty message would be untrue.
    expect(screen.queryByText("No items found")).not.toBeInTheDocument();
  });

  it("says nothing matches when a filter matches nothing", async () => {
    const user = userEvent.setup();

    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        emptyMessage="No items found"
        searchFields={(r) => [r.name, r.category]}
        filterData={["Group A", "Group C"]}
        filterLabel="Filter items"
        filterAriaLabel="Filter items"
        filterPredicate={(filters) => (r) => filters.includes(r.category)}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filter items" }));
    await user.click(screen.getByLabelText("Filter items", { selector: "input" }));
    await user.click(await screen.findByRole("option", { name: "Group C" }));

    expect(screen.getByText("Nothing matches your search or filter.")).toBeInTheDocument();
    expect(screen.queryByText("No items found")).not.toBeInTheDocument();
  });

  it("keeps the list's empty message for a list with nothing in it", () => {
    renderWithRouter(
      <DataTableControlled<Item>
        data={[]}
        columns={columns}
        getRowKey={(r) => r.id}
        emptyMessage="No items found"
        searchFields={(r) => [r.name, r.category]}
      />,
    );

    expect(screen.getByText("No items found")).toBeInTheDocument();
  });

  it("keeps the list's empty message when a list with nothing in it is searched", async () => {
    const user = userEvent.setup();

    renderWithRouter(
      <DataTableControlled<Item>
        data={[]}
        columns={columns}
        getRowKey={(r) => r.id}
        emptyMessage="No items found"
        searchFields={(r) => [r.name, r.category]}
      />,
    );

    await user.click(screen.getByLabelText("Open search"));
    await user.type(screen.getByLabelText("Search"), "zzz");

    // The list is empty whatever the search, so saying nothing matches
    // would leave the person thinking their search was the problem.
    expect(screen.getByText("No items found")).toBeInTheDocument();
    expect(
      screen.queryByText("Nothing matches your search or filter."),
    ).not.toBeInTheDocument();
  });

  it("shows search, and no filter when there is nothing to filter by", () => {
    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        searchFields={(r) => [r.name, r.category]}
        filterPredicate={() => () => true}
      />,
    );

    expect(screen.getByLabelText("Open search")).toBeInTheDocument();
    expect(screen.queryByLabelText("Filter")).not.toBeInTheDocument();
  });

  it("shows no filter for an empty list of options", () => {
    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        filterData={[]}
        searchFields={(r) => [r.name, r.category]}
        filterPredicate={() => () => true}
      />,
    );

    expect(screen.queryByLabelText("Filter")).not.toBeInTheDocument();
  });

  it("shows no filter for options with no way to apply them", () => {
    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        filterData={["a"]}
        searchFields={(r) => [r.name, r.category]}
      />,
    );

    expect(screen.queryByLabelText("Filter")).not.toBeInTheDocument();
  });

  describe("An empty action", () => {
    const emptyAction = <button type="button">Add the first item</button>;

    it("draws the action, with no table, search or action, for a list with nothing in it", () => {
      renderWithRouter(
        <DataTableControlled<Item>
          data={[]}
          columns={columns}
          getRowKey={(r) => r.id}
          emptyMessage="No items found"
          emptyAction={emptyAction}
          searchFields={(r) => [r.name, r.category]}
          action={<button type="button">Add item</button>}
        />,
      );

      expect(screen.getByRole("button", { name: "Add the first item" })).toBeInTheDocument();
      expect(screen.queryByText("No items found")).not.toBeInTheDocument();
      expect(screen.queryByLabelText("Open search")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Add item" })).not.toBeInTheDocument();
    });

    it("draws the table, not the action, once there is a row", () => {
      renderWithRouter(
        <DataTableControlled
          data={items}
          columns={columns}
          getRowKey={(r) => r.id}
          emptyAction={emptyAction}
          searchFields={(r) => [r.name, r.category]}
        />,
      );

      expect(screen.getByText("Alpha")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Add the first item" }),
      ).not.toBeInTheDocument();
    });

    it("keeps the table and its search when a search matches nothing", async () => {
      const user = userEvent.setup();

      renderWithRouter(
        <DataTableControlled
          data={items}
          columns={columns}
          getRowKey={(r) => r.id}
          emptyMessage="No items found"
          emptyAction={emptyAction}
          searchFields={(r) => [r.name, r.category]}
        />,
      );

      await user.click(screen.getByLabelText("Open search"));
      const search = screen.getByLabelText("Search");
      await user.type(search, "zzz");

      expect(screen.getByText("Nothing matches your search or filter.")).toBeInTheDocument();
      expect(search).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Add the first item" }),
      ).not.toBeInTheDocument();

      await user.clear(search);

      expect(screen.getByText("Alpha")).toBeInTheDocument();
    });
  });

  it("shows an action in the same row as search and filter", () => {
    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        searchFields={(r) => [r.name, r.category]}
        filterPredicate={() => () => true}
        action={<button>Add item</button>}
      />,
    );

    const action = screen.getByRole("button", { name: "Add item" });
    const search = screen.getByLabelText("Open search");
    expect(action.parentElement).toBe(search.parentElement);
    // Before the search, so the row reads action, search, then any filter.
    expect(
      action.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows no action when none is given", () => {
    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        searchFields={(r) => [r.name, r.category]}
      />,
    );

    expect(screen.queryByRole("button", { name: "Add item" })).not.toBeInTheDocument();
  });

  it("renders filter button when filterData is provided", () => {
    const filterData = [
      {
        group: "Category",
        items: [{ value: "a", label: "Group A" }],
      },
    ];

    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        filterData={filterData}
        searchFields={(r) => [r.name, r.category]}
        filterPredicate={() => () => true}
      />,
    );

    expect(screen.getByLabelText("Filter")).toBeInTheDocument();
  });

  it("tells screen readers how many rows a search leaves", async () => {
    const user = userEvent.setup();
    renderWithRouter(
      <DataTableControlled
        data={items}
        columns={columns}
        getRowKey={(r) => r.id}
        searchFields={(r) => [r.name, r.category]}
        filterPredicate={() => () => true}
      />,
    );

    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();

    await user.click(screen.getByLabelText("Open search"));
    await user.type(screen.getByLabelText("Search"), "Group A");
    expect(status).toHaveTextContent("2 results");

    await user.clear(screen.getByLabelText("Search"));
    await user.type(screen.getByLabelText("Search"), "Beta");
    expect(status).toHaveTextContent("1 result");
  });
});
