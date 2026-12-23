/**
 * WorkshopTable tests: every workshop recorded, newest held first, by
 * the day held, each opening its own page, and recording
 * offered only to the person who may (ADR 0019).
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { DETAILED_WORKSHOP, LATE_RECORDED_WORKSHOPS } from "@/test/safetyFile";
import { renderWithRouter } from "@/test/test-utils";
import WorkshopTable from "./WorkshopTable";

function bodyRows(): HTMLElement[] {
  const [, ...rows] = within(screen.getByRole("table")).getAllByRole("row");

  return rows;
}

describe("WorkshopTable", () => {
  it("lists newest held first, even when an older one was recorded last", () => {
    renderWithRouter(
      <WorkshopTable onOpen={vi.fn()} workshops={LATE_RECORDED_WORKSHOPS.workshops} />,
    );

    const held = bodyRows().map((row) => within(row).getAllByRole("cell")[0]?.textContent);

    expect(held).toEqual(["14 December 2026", "30 November 2026", "10 June 2026"]);
  });

  it("lists two held the same day with the one recorded later first", () => {
    const first = { ...DETAILED_WORKSHOP, number: 1, title: "Recorded first" };
    const second = { ...DETAILED_WORKSHOP, number: 2, title: "Recorded second" };
    renderWithRouter(<WorkshopTable onOpen={vi.fn()} workshops={[first, second]} />);

    const titles = bodyRows().map((row) => within(row).getAllByRole("cell")[1]?.textContent);

    expect(titles).toEqual(["Recorded second", "Recorded first"]);
  });

  it("shows the day held, title, attendees and next due by day, and nothing else", () => {
    renderWithRouter(<WorkshopTable onOpen={vi.fn()} workshops={[DETAILED_WORKSHOP]} />);

    const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
    const [row] = bodyRows();
    if (!row) throw new Error("The sample has one workshop");
    const cells = within(row).getAllByRole("cell");

    expect(headers).toEqual(["Held on", "Title", "Attendees", "Next due by"]);
    expect(cells[1]).toHaveTextContent("Go-live hazard workshop");
    expect(cells[2]?.textContent).toBe(DETAILED_WORKSHOP.attendees.join(", "));
    expect(screen.queryByText("Before first going live")).toBeNull();
    expect(screen.queryByText(DETAILED_WORKSHOP.recorded_by_name)).toBeNull();
  });

  it("shows a - for a title, attendees or next due by day that was not given", () => {
    renderWithRouter(
      <WorkshopTable onOpen={vi.fn()} workshops={LATE_RECORDED_WORKSHOPS.workshops} />,
    );

    const [, november] = bodyRows();
    if (!november) throw new Error("The sample has three workshops");
    const cells = within(november).getAllByRole("cell");

    expect(cells.map((cell) => cell.textContent)).toEqual(["30 November 2026", "-", "-", "-"]);
  });

  it("finds a workshop by its title", async () => {
    const user = userEvent.setup();
    renderWithRouter(
      <WorkshopTable onOpen={vi.fn()} workshops={LATE_RECORDED_WORKSHOPS.workshops} />,
    );

    await user.click(screen.getByLabelText("Open search"));
    await user.type(screen.getByLabelText("Search"), "Ward expansion");

    expect(bodyRows().map((row) => within(row).getAllByRole("cell")[0]?.textContent)).toEqual([
      "14 December 2026",
    ]);
  });

  it("opens a workshop's page by its number, by click or from the keyboard", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    renderWithRouter(
      <WorkshopTable onOpen={onOpen} workshops={LATE_RECORDED_WORKSHOPS.workshops} />,
    );

    await user.click(screen.getByText("14 December 2026"));
    expect(onOpen).toHaveBeenLastCalledWith(2);

    within(screen.getByRole("table")).getByRole("button", { name: "30 November 2026" }).focus();
    await user.keyboard("{Enter}");
    expect(onOpen).toHaveBeenLastCalledWith(3);
  });

  it("marks no entry as the one reminders go by", () => {
    renderWithRouter(
      <WorkshopTable onOpen={vi.fn()} workshops={LATE_RECORDED_WORKSHOPS.workshops} />,
    );

    expect(screen.queryByText(/Reminders go by/)).toBeNull();
  });

  it("shows the next due by day, and not who recorded each or when", () => {
    renderWithRouter(
      <WorkshopTable onOpen={vi.fn()} workshops={LATE_RECORDED_WORKSHOPS.workshops} />,
    );

    const [top] = bodyRows();
    if (!top) throw new Error("The sample has three workshops");

    expect(within(top).getByText("1 June 2027")).toBeVisible();
    expect(screen.queryByText("Dr Anita Patel")).toBeNull();
    expect(screen.queryByText(/20 Dec 2026/)).toBeNull();
  });

  it("offers Record a workshop to the person who may record one", async () => {
    const user = userEvent.setup();
    const onRecord = vi.fn();
    renderWithRouter(
      <WorkshopTable
        onOpen={vi.fn()}
        workshops={LATE_RECORDED_WORKSHOPS.workshops}
        onRecord={onRecord}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Record a workshop" }));

    expect(onRecord).toHaveBeenCalledTimes(1);
  });

  it("offers nothing to anyone else", () => {
    renderWithRouter(
      <WorkshopTable onOpen={vi.fn()} workshops={LATE_RECORDED_WORKSHOPS.workshops} />,
    );

    expect(screen.queryByRole("button", { name: "Record a workshop" })).toBeNull();
  });

  it("offers a card to record the first, when none is recorded", async () => {
    const user = userEvent.setup();
    const onRecord = vi.fn();
    renderWithRouter(<WorkshopTable onOpen={vi.fn()} workshops={[]} onRecord={onRecord} />);

    expect(screen.getByText("No workshop recorded yet")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Record a workshop" }));

    expect(onRecord).toHaveBeenCalledTimes(1);
  });

  it("says none is recorded to a reader who may not record one", () => {
    renderWithRouter(<WorkshopTable onOpen={vi.fn()} workshops={[]} />);

    expect(screen.getByText("No workshop recorded yet.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Record a workshop" })).toBeNull();
  });
});
