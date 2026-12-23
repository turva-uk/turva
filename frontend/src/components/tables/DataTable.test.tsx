/**
 * DataTable Component Tests
 *
 * Tests for the DataTable component covering:
 * - Rendering with data
 * - Column rendering with custom render functions
 * - Row click interactions
 * - Loading, error, and empty states
 * - Type safety with different data structures
 */

import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { mutedTextColourValues } from "@/theme";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import { Badge } from "@mantine/core";
import DataTable, { type Column } from "./DataTable";
import classes from "./DataTable.module.css";

interface TestUser {
  id: number;
  name: string;
  email: string;
}

interface TestHazard {
  id: string;
  name: string;
  status: "active" | "inactive";
}

describe("DataTable", () => {
  it("names the table by its label for a screen reader, without showing it", () => {
    renderWithMantine(
      <DataTable<{ id: string; name: string }>
        data={[{ id: "1", name: "Anita" }]}
        columns={[{ header: "Name", render: (row) => row.name }]}
        getRowKey={(row) => row.id}
        label="Members of this organisation"
      />,
    );

    expect(
      screen.getByRole("table", { name: "Members of this organisation" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Members of this organisation")).not.toBeInTheDocument();
  });

  describe("Rendering with data", () => {
    it("renders table with headers and data rows", () => {
      const users: TestUser[] = [
        { id: 1, name: "Alice", email: "alice@example.com" },
        { id: 2, name: "Bob", email: "bob@example.com" },
      ];

      const columns: Column<TestUser>[] = [
        { header: "Name", render: (user) => user.name },
        { header: "Email", render: (user) => user.email },
      ];

      renderWithMantine(
        <DataTable
          data={users}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(user) => user.id}
        />,
      );

      // Check headers
      expect(screen.getByText("Name")).toBeInTheDocument();
      expect(screen.getByText("Email")).toBeInTheDocument();

      // Check data
      expect(screen.getByText("Alice")).toBeInTheDocument();
      expect(screen.getByText("alice@example.com")).toBeInTheDocument();
      expect(screen.getByText("Bob")).toBeInTheDocument();
      expect(screen.getByText("bob@example.com")).toBeInTheDocument();
    });

    it("renders custom components in cells", () => {
      const hazards: TestHazard[] = [
        { id: "h1", name: "Wrong record opened", status: "active" },
        { id: "h2", name: "Allergy not shown", status: "inactive" },
      ];

      const columns: Column<TestHazard>[] = [
        {
          header: "Name",
          render: (hazard) => hazard.name,
        },
        {
          header: "Status",
          render: (hazard) => (
            <Badge
              color={hazard.status === "active" ? "var(--success-color)" : "var(--alert-color)"}
            >
              {hazard.status}
            </Badge>
          ),
        },
      ];

      renderWithMantine(
        <DataTable
          data={hazards}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(hazard) => hazard.id}
        />,
      );

      expect(screen.getByText("Wrong record opened")).toBeInTheDocument();
      expect(screen.getByText("active")).toBeInTheDocument();
      expect(screen.getByText("Allergy not shown")).toBeInTheDocument();
      expect(screen.getByText("inactive")).toBeInTheDocument();
    });
  });

  describe("Row interactions", () => {
    it("calls onRowClick with row data when row is clicked", async () => {
      const user = userEvent.setup();
      const users: TestUser[] = [{ id: 1, name: "Alice", email: "alice@example.com" }];

      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];

      const handleRowClick = vi.fn();

      renderWithMantine(
        <DataTable
          data={users}
          columns={columns}
          onRowClick={handleRowClick}
          getRowKey={(u) => u.id}
        />,
      );

      const row = screen.getByText("Alice").closest("tr");
      await user.click(row!);

      expect(handleRowClick).toHaveBeenCalledWith(users[0]);
      expect(handleRowClick).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["highlights a row on hover when it opens", vi.fn(), true],
      ["leaves a row as it is on hover when it does not open", undefined, false],
    ])("%s", (_name, onRowClick, highlighted) => {
      renderWithMantine(
        <DataTable
          data={[{ id: 1, name: "Alice" }]}
          columns={[{ header: "Name", render: (user) => user.name }]}
          onRowClick={onRowClick}
          getRowKey={(user) => user.id}
        />,
      );

      // Mantine marks the rows it highlights with `data-hover`.
      expect(screen.getByText("Alice").closest("tr")?.hasAttribute("data-hover")).toBe(
        highlighted,
      );
    });

    it("opens a row from its first cell, which is a button named by its own text", async () => {
      const user = userEvent.setup();
      const users: TestUser[] = [{ id: 1, name: "Alice", email: "alice@example.com" }];
      const columns: Column<TestUser>[] = [
        { header: "Name", render: (u) => u.name },
        { header: "Email", render: (u) => u.email },
      ];
      const handleRowClick = vi.fn();

      renderWithMantine(
        <DataTable
          data={users}
          columns={columns}
          onRowClick={handleRowClick}
          getRowKey={(u) => u.id}
        />,
      );
      await user.click(screen.getByRole("button", { name: "Alice" }));

      expect(
        screen.queryByRole("button", { name: "alice@example.com" }),
      ).not.toBeInTheDocument();
      expect(handleRowClick).toHaveBeenCalledExactlyOnceWith(users[0]);
    });

    it("applies pointer cursor to rows", () => {
      const users: TestUser[] = [{ id: 1, name: "Alice", email: "alice@example.com" }];

      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];

      renderWithMantine(
        <DataTable
          data={users}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(u) => u.id}
        />,
      );

      const row = screen.getByText("Alice").closest("tr");
      expect(row).toHaveStyle({ cursor: "pointer" });
    });

    it("draws a row it may not open without a click, a pointer or a button", async () => {
      const user = userEvent.setup();
      const users: TestUser[] = [
        { id: 1, name: "Alice", email: "alice@example.com" },
        { id: 2, name: "Bob", email: "bob@example.com" },
      ];
      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];
      const handleRowClick = vi.fn();

      renderWithMantine(
        <DataTable
          data={users}
          columns={columns}
          onRowClick={handleRowClick}
          canOpenRow={(u) => u.name !== "Bob"}
          getRowKey={(u) => u.id}
        />,
      );
      const bob = screen.getByText("Bob");
      await user.click(bob);

      expect(screen.getByRole("button", { name: "Alice" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Bob" })).not.toBeInTheDocument();
      expect(bob.closest("tr")).not.toHaveStyle({ cursor: "pointer" });
      expect(handleRowClick).not.toHaveBeenCalled();
    });
  });

  describe("Loading state", () => {
    it("announces loading, then goes quiet once loaded", () => {
      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];
      const { rerender } = renderWithMantine(
        <DataTable data={[]} columns={columns} getRowKey={(u) => u.id} loading />,
      );
      const status = screen.getByRole("status");
      expect(status).toHaveTextContent("Loading");

      rerender(<DataTable data={[]} columns={columns} getRowKey={(u) => u.id} />);
      // The same region, still mounted, now empty
      expect(screen.getByRole("status")).toBe(status);
      expect(status).toBeEmptyDOMElement();
    });

    it("shows skeleton loaders when loading", () => {
      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];

      const { container } = renderWithMantine(
        <DataTable
          data={[]}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(u) => u.id}
          loading
        />,
      );

      // Loading state shows a table with skeleton rows
      const table = container.querySelector("table");
      expect(table).toBeInTheDocument();

      // Headers are visible but no real data
      expect(screen.getByText("Name")).toBeInTheDocument();
    });

    it("does not show data rows when loading", () => {
      const users: TestUser[] = [{ id: 1, name: "Alice", email: "alice@example.com" }];

      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];

      renderWithMantine(
        <DataTable
          data={users}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(u) => u.id}
          loading
        />,
      );

      // Headers shown, but data content is not rendered
      expect(screen.getByText("Name")).toBeInTheDocument();
      expect(screen.queryByText("Alice")).not.toBeInTheDocument();
    });
  });

  describe("The controls row", () => {
    const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];
    const controls = <button type="button">Add user</button>;

    it("keeps the table's action while the rows load", () => {
      renderWithMantine(
        <DataTable
          data={[]}
          columns={columns}
          getRowKey={(u) => u.id}
          controls={controls}
          loading
        />,
      );

      expect(screen.getByRole("button", { name: "Add user" })).toBeInTheDocument();
    });

    it("keeps the table's action when the rows fail to load", () => {
      renderWithMantine(
        <DataTable
          data={[]}
          columns={columns}
          getRowKey={(u) => u.id}
          controls={controls}
          error="Failed to load data"
        />,
      );

      expect(screen.getByRole("button", { name: "Add user" })).toBeInTheDocument();
      expect(screen.getByText("Failed to load data")).toBeInTheDocument();
    });
  });

  describe("Error state", () => {
    it("shows error alert when error is provided", () => {
      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];

      renderWithMantine(
        <DataTable
          data={[]}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(u) => u.id}
          error="Failed to load data"
        />,
      );

      expect(screen.getByText("Error loading data")).toBeInTheDocument();
      expect(screen.getByText("Failed to load data")).toBeInTheDocument();
    });

    it("does not show table when error is present", () => {
      const users: TestUser[] = [{ id: 1, name: "Alice", email: "alice@example.com" }];

      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];

      renderWithMantine(
        <DataTable
          data={users}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(u) => u.id}
          error="Error occurred"
        />,
      );

      expect(screen.queryByText("Name")).not.toBeInTheDocument();
      expect(screen.queryByText("Alice")).not.toBeInTheDocument();
    });
  });

  describe("Empty state", () => {
    it("shows default empty message when no data", () => {
      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];

      renderWithMantine(
        <DataTable data={[]} columns={columns} onRowClick={vi.fn()} getRowKey={(u) => u.id} />,
      );

      expect(screen.getByText("No data found")).toBeInTheDocument();
    });

    it("shows custom empty message when provided", () => {
      const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];

      renderWithMantine(
        <DataTable
          data={[]}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(u) => u.id}
          emptyMessage="No users found"
        />,
      );

      expect(screen.getByText("No users found")).toBeInTheDocument();
    });
  });

  describe("An empty action", () => {
    const columns: Column<TestUser>[] = [{ header: "Name", render: (u) => u.name }];
    const emptyAction = <button type="button">Add the first user</button>;
    const controls = <button type="button">Add user</button>;

    it("draws the action in place of an empty table and its controls", () => {
      renderWithMantine(
        <DataTable
          data={[]}
          columns={columns}
          getRowKey={(u) => u.id}
          emptyMessage="No users found"
          emptyAction={emptyAction}
          controls={controls}
          label="Users"
        />,
      );

      expect(screen.getByRole("button", { name: "Add the first user" })).toBeInTheDocument();
      expect(screen.queryByText("No users found")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Add user" })).not.toBeInTheDocument();
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    });

    it("draws the table, not the action, once there is a row", () => {
      renderWithMantine(
        <DataTable
          data={[{ id: 1, name: "Alice", email: "alice@example.com" }]}
          columns={columns}
          getRowKey={(u) => u.id}
          emptyAction={emptyAction}
          controls={controls}
        />,
      );

      expect(screen.getByText("Alice")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add user" })).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Add the first user" }),
      ).not.toBeInTheDocument();
    });

    it("does not draw the action while the rows load", () => {
      renderWithMantine(
        <DataTable
          data={[]}
          columns={columns}
          getRowKey={(u) => u.id}
          emptyAction={emptyAction}
          controls={controls}
          loading
        />,
      );

      expect(
        screen.queryByRole("button", { name: "Add the first user" }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Add user" })).toBeInTheDocument();
    });

    it("does not draw the action when the rows fail to load", () => {
      renderWithMantine(
        <DataTable
          data={[]}
          columns={columns}
          getRowKey={(u) => u.id}
          emptyAction={emptyAction}
          error="Failed to load data"
        />,
      );

      expect(screen.getByText("Failed to load data")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Add the first user" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("Column configuration", () => {
    it("applies custom column width", () => {
      const users: TestUser[] = [{ id: 1, name: "Alice", email: "alice@example.com" }];

      const columns: Column<TestUser>[] = [
        { header: "Name", render: (u) => u.name, width: "200px" },
        { header: "Email", render: (u) => u.email },
      ];

      renderWithMantine(
        <DataTable
          data={users}
          columns={columns}
          onRowClick={vi.fn()}
          getRowKey={(u) => u.id}
        />,
      );

      const headers = screen.getAllByRole("columnheader");
      expect(headers[0]).toHaveStyle({ width: "200px" });
    });

    it("keeps every header from breaking inside a word, sortable or not", () => {
      const users: TestUser[] = [{ id: 1, name: "Alice", email: "alice@example.com" }];
      const columns: Column<TestUser>[] = [
        {
          header: "Authorised here",
          render: (u) => u.name,
          accessor: (u) => u.name,
          width: "140px",
        },
        { header: "Email", render: (u) => u.email },
      ];

      renderWithMantine(<DataTable data={users} columns={columns} getRowKey={(u) => u.id} />);

      const headers = screen.getAllByRole("columnheader");
      expect(headers).toHaveLength(2);
      headers.forEach((header) =>
        expect(header).toHaveClass(classes.header ?? "missing-css-module-class"),
      );
    });
  });

  describe("Pagination", () => {
    const manyUsers: TestUser[] = Array.from({ length: 12 }, (_, i) => ({
      id: i + 1,
      name: `User ${i + 1}`,
      email: `user${i + 1}@example.com`,
    }));

    const columns: Column<TestUser>[] = [
      { header: "Name", render: (u) => u.name },
      { header: "Email", render: (u) => u.email },
    ];

    it("shows pagination when data exceeds pageSize", () => {
      renderWithMantine(
        <DataTable data={manyUsers} columns={columns} getRowKey={(u) => u.id} pageSize={5} />,
      );

      // Should show page 1 data
      expect(screen.getByText("User 1")).toBeInTheDocument();
      expect(screen.getByText("User 5")).toBeInTheDocument();
      // Should NOT show page 2 data
      expect(screen.queryByText("User 6")).not.toBeInTheDocument();
      // Pagination control should be present
      expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    });

    it("does not show pagination when data fits in one page", () => {
      const fewUsers = manyUsers.slice(0, 3);

      renderWithMantine(
        <DataTable data={fewUsers} columns={columns} getRowKey={(u) => u.id} pageSize={5} />,
      );

      expect(screen.getByText("User 1")).toBeInTheDocument();
      expect(screen.queryByText(/Page \d+ of \d+/)).not.toBeInTheDocument();
    });

    it("navigates to next page on click", async () => {
      const user = userEvent.setup();

      renderWithMantine(
        <DataTable data={manyUsers} columns={columns} getRowKey={(u) => u.id} pageSize={5} />,
      );

      // Click next page
      await user.click(screen.getByRole("button", { name: "Next page" }));

      // Should show page 2 data
      expect(screen.getByText("User 6")).toBeInTheDocument();
      expect(screen.getByText("User 10")).toBeInTheDocument();
      // Should NOT show page 1 data
      expect(screen.queryByText("User 1")).not.toBeInTheDocument();
    });

    it("does not show pagination when pageSize is not set", () => {
      renderWithMantine(
        <DataTable data={manyUsers} columns={columns} getRowKey={(u) => u.id} />,
      );

      // All data should be visible
      expect(screen.getByText("User 1")).toBeInTheDocument();
      expect(screen.getByText("User 12")).toBeInTheDocument();
      // No pagination buttons
      expect(screen.queryByText(/Page \d+ of \d+/)).not.toBeInTheDocument();
    });
  });

  describe("Sorting", () => {
    const users: TestUser[] = [
      { id: 1, name: "Charlie", email: "charlie@example.com" },
      { id: 2, name: "Alice", email: "alice@example.com" },
      { id: 3, name: "Bob", email: "bob@example.com" },
    ];

    const sortableColumns: Column<TestUser>[] = [
      {
        header: "Name",
        render: (u) => u.name,
        accessor: (u) => u.name,
      },
      {
        header: "Email",
        render: (u) => u.email,
        accessor: (u) => u.email,
      },
    ];

    it("renders sort buttons on columns with accessor", () => {
      renderWithMantine(
        <DataTable data={users} columns={sortableColumns} getRowKey={(u) => u.id} />,
      );

      expect(screen.getByRole("button", { name: "Sort by Name" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sort by Email" })).toBeInTheDocument();
    });

    it("does not render sort button on columns without accessor", () => {
      const mixedColumns: Column<TestUser>[] = [
        {
          header: "Name",
          render: (u) => u.name,
          accessor: (u) => u.name,
        },
        { header: "Email", render: (u) => u.email },
      ];

      renderWithMantine(
        <DataTable data={users} columns={mixedColumns} getRowKey={(u) => u.id} />,
      );

      expect(screen.getByRole("button", { name: "Sort by Name" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Sort by Email" })).not.toBeInTheDocument();
    });

    it("sorts ascending on first click", async () => {
      const user = userEvent.setup();

      renderWithMantine(
        <DataTable data={users} columns={sortableColumns} getRowKey={(u) => u.id} />,
      );

      await user.click(screen.getByRole("button", { name: "Sort by Name" }));

      const cells = screen.getAllByRole("cell");
      // First row should be Alice (sorted asc)
      expect(cells[0]).toHaveTextContent("Alice");
      expect(cells[2]).toHaveTextContent("Bob");
      expect(cells[4]).toHaveTextContent("Charlie");
    });

    it("sorts descending on second click", async () => {
      const user = userEvent.setup();

      renderWithMantine(
        <DataTable data={users} columns={sortableColumns} getRowKey={(u) => u.id} />,
      );

      const sortButton = screen.getByRole("button", { name: "Sort by Name" });
      await user.click(sortButton);
      await user.click(sortButton);

      const cells = screen.getAllByRole("cell");
      // First row should be Charlie (sorted desc)
      expect(cells[0]).toHaveTextContent("Charlie");
      expect(cells[2]).toHaveTextContent("Bob");
      expect(cells[4]).toHaveTextContent("Alice");
    });

    it("removes sort on third click (returns to original order)", async () => {
      const user = userEvent.setup();

      renderWithMantine(
        <DataTable data={users} columns={sortableColumns} getRowKey={(u) => u.id} />,
      );

      const sortButton = screen.getByRole("button", { name: "Sort by Name" });
      await user.click(sortButton); // asc
      await user.click(sortButton); // desc
      await user.click(sortButton); // none

      const cells = screen.getAllByRole("cell");
      // Original order: Charlie, Alice, Bob
      expect(cells[0]).toHaveTextContent("Charlie");
      expect(cells[2]).toHaveTextContent("Alice");
      expect(cells[4]).toHaveTextContent("Bob");
    });

    it("sorts numerically when accessor returns numbers", async () => {
      const user = userEvent.setup();

      const numericColumns: Column<TestUser>[] = [
        {
          header: "ID",
          render: (u) => u.id.toString(),
          accessor: (u) => u.id,
        },
        { header: "Name", render: (u) => u.name },
      ];

      const unorderedUsers: TestUser[] = [
        { id: 3, name: "C", email: "c@example.com" },
        { id: 1, name: "A", email: "a@example.com" },
        { id: 2, name: "B", email: "b@example.com" },
      ];

      renderWithMantine(
        <DataTable data={unorderedUsers} columns={numericColumns} getRowKey={(u) => u.id} />,
      );

      await user.click(screen.getByRole("button", { name: "Sort by ID" }));

      const cells = screen.getAllByRole("cell");
      expect(cells[0]).toHaveTextContent("1");
      expect(cells[2]).toHaveTextContent("2");
      expect(cells[4]).toHaveTextContent("3");
    });
  });

  describe("rows to do", () => {
    const people = [
      { id: "1", name: "Priya Shah", file: "Fictional demo file" },
      { id: "2", name: "Tom Ellis", file: "Fictional second file" },
    ];
    const columns: Column<(typeof people)[number]>[] = [
      { header: "Name", render: (row) => row.name },
      { header: "File", render: (row) => row.file },
    ];

    it("draws every cell of a row to do heavy, and names it in the row's button", () => {
      renderWithMantine(
        <DataTable
          data={people}
          columns={columns}
          getRowKey={(row) => row.id}
          onRowClick={vi.fn()}
          isToDo={(row) => row.id === "1"}
        />,
      );

      expect(screen.getByRole("button", { name: "To do: Priya Shah" })).toBeInTheDocument();
      expect(screen.getByText("Priya Shah")).toHaveStyle({ fontWeight: "800" });
      expect(screen.getByText("Fictional demo file")).toHaveStyle({ fontWeight: "800" });
      // Said once, in the first cell, not before every cell.
      expect(screen.getAllByText(/To do/)).toHaveLength(1);
      expect(screen.getByRole("button", { name: "Tom Ellis" })).toBeInTheDocument();
      expect(screen.getByText("Tom Ellis")).toHaveStyle({ fontWeight: "500" });
      expect(screen.getByText("Fictional second file")).toHaveStyle({ fontWeight: "500" });
    });

    it("draws every row as usual when it is left out", () => {
      renderWithMantine(
        <DataTable data={people} columns={columns} getRowKey={(row) => row.id} />,
      );

      expect(screen.getByText("Priya Shah")).toHaveStyle({ fontWeight: "500" });
      expect(screen.queryByText(/To do/)).not.toBeInTheDocument();
    });
  });

  describe("rows their person can no longer act on", () => {
    const people = [
      { id: "1", name: "Priya Shah", file: "Fictional demo file" },
      { id: "2", name: "Tom Ellis", file: "Fictional second file" },
    ];
    const columns: Column<(typeof people)[number]>[] = [
      { header: "Name", render: (row) => row.name },
      { header: "File", render: (row) => row.file },
    ];

    it("draws every cell of such a row in the muted colour, and still opens it", async () => {
      const onRowClick = vi.fn();
      renderWithMantine(
        <DataTable
          data={people}
          columns={columns}
          getRowKey={(row) => row.id}
          onRowClick={onRowClick}
          isMuted={(row) => row.id === "1"}
        />,
      );

      for (const text of ["Priya Shah", "Fictional demo file"])
        expect(screen.getByText(text)).toHaveStyle({ color: mutedTextColourValues.light });
      for (const text of ["Tom Ellis", "Fictional second file"])
        expect(screen.getByText(text)).not.toHaveStyle({ color: mutedTextColourValues.light });
      await userEvent.click(screen.getByRole("button", { name: "Priya Shah" }));
      expect(onRowClick).toHaveBeenCalledWith(people[0]);
    });
  });
});
