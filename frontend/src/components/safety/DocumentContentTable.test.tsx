/**
 * DocumentContentTable Component Tests
 *
 * Which tables it is given is tested in `documentTable.test.ts`, and the
 * rules on what a cell may hold on `DocumentNodes`, which draws them.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation, useNavigate } from "react-router";

import type { DocumentNode } from "@/lib/safety";
import { renderWithRouter } from "@/test/test-utils";

import DocumentContentTable from "./DocumentContentTable";
import type { DocumentTableData } from "./documentTable";

const text = (value: string): DocumentNode[] => [{ type: "text", text: value }];

const HAZARDS: DocumentTableData = {
  headers: ["ID", "Hazard"],
  rows: [
    [text("HAZ-002"), text("Wrong patient")],
    [text("HAZ-001"), text("Missed reading")],
  ],
  targets: [
    { fragment: "haz-002", label: "HAZ-002" },
    { fragment: "100% reviewed", label: "HAZ-001" },
  ],
};

function Address() {
  const navigate = useNavigate();

  return (
    <>
      <output aria-label="Address">{useLocation().hash}</output>
      <button onClick={() => void navigate(-1)}>Back</button>
    </>
  );
}

function show(table: DocumentTableData) {
  return renderWithRouter(
    <>
      <DocumentContentTable
        table={table}
        label="Hazards"
        renderNodes={(nodes) => nodes.map((node) => (node.type === "text" ? node.text : null))}
      />
      <h3 id="doc-haz-002">Wrong patient detail</h3>
      <h3 id="doc-100% reviewed">Missed reading detail</h3>
      <Address />
    </>,
    // Its own address each time, with none left by the test before.
    { routePath: "/" },
  );
}

const scroll = vi.fn();
Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
  configurable: true,
  value: scroll,
});

afterEach(() => scroll.mockClear());

describe("DocumentContentTable", () => {
  it("keeps the document's order and headings, with nothing to sort or page by", () => {
    show(HAZARDS);

    const table = screen.getByRole("table", { name: "Hazards" });
    const ids = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[0]?.textContent);

    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["ID", "Hazard"]);
    expect(ids).toEqual(["HAZ-002", "HAZ-001"]);
    expect(screen.queryByRole("button", { name: /sort|page/i })).not.toBeInTheDocument();
  });

  it("opens a row's section with a click anywhere along it, and moves focus there", async () => {
    show(HAZARDS);
    await userEvent.setup().click(screen.getByText("Wrong patient"));

    const section = screen.getByRole("heading", { name: "Wrong patient detail" });
    expect(section).toHaveFocus();
    expect(section).toHaveAttribute("tabindex", "-1");
    expect(scroll.mock.contexts).toEqual([section]);
    expect(screen.getByLabelText("Address")).toHaveTextContent("#doc-haz-002");
  });

  it("opens a row's section by keyboard, and again when it is already the address", async () => {
    show(HAZARDS);
    const user = userEvent.setup();
    const section = screen.getByRole("heading", { name: "Wrong patient detail" });

    for (const times of [1, 2]) {
      screen.getByRole("button", { name: "HAZ-002" }).focus();
      await user.keyboard("{Enter}");
      expect(section).toHaveFocus();
      expect(scroll).toHaveBeenCalledTimes(times);
    }

    // The second opening added no step, so one Back leaves the section.
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Address")).toBeEmptyDOMElement();
  });

  it("encodes the section once in the address, and finds it by its literal id", async () => {
    show(HAZARDS);
    await userEvent.setup().click(screen.getByRole("button", { name: "HAZ-001" }));

    expect(screen.getByRole("heading", { name: "Missed reading detail" })).toHaveFocus();
    expect(screen.getByLabelText("Address")).toHaveTextContent("#doc-100%25%20reviewed");
  });

  it("does nothing when the section is not in the document", async () => {
    show({
      ...HAZARDS,
      targets: [
        { fragment: "missing", label: "HAZ-002" },
        { fragment: "missing", label: "HAZ-001" },
      ],
    });
    await userEvent.setup().click(screen.getByRole("button", { name: "HAZ-002" }));

    expect(scroll).not.toHaveBeenCalled();
  });

  it("shows labels and values with no headings, and no rows to open", () => {
    show({ headers: null, rows: [[text("Created"), text("2026-02-10")]], targets: null });

    const table = screen.getByRole("table", { name: "Hazards" });
    expect(table.querySelector("thead")).toBeNull();
    expect(within(table).getByRole("cell", { name: "Created" })).toBeInTheDocument();
    expect(within(table).getByRole("cell", { name: "2026-02-10" })).toBeInTheDocument();
    expect(within(table).queryByRole("button")).not.toBeInTheDocument();
  });
});
