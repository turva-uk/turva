/**
 * WorkshopTable tests: every workshop recorded, newest recorded first, with
 * the one reminders go by marked, and recording offered only to the person
 * who may (ADR 0018).
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { LATE_RECORDED_WORKSHOPS } from "@/test/safetyFile";
import { renderWithRouter } from "@/test/test-utils";
import WorkshopTable, { COUNTS_FOR_REMINDERS } from "./WorkshopTable";

function bodyRows(): HTMLElement[] {
  const [, ...rows] = within(screen.getByRole("table")).getAllByRole("row");

  return rows;
}

describe("WorkshopTable", () => {
  it("lists newest recorded first, so a workshop recorded late comes first", () => {
    renderWithRouter(<WorkshopTable workshops={LATE_RECORDED_WORKSHOPS.workshops} />);

    const held = bodyRows().map((row) => within(row).getAllByRole("cell")[0]?.textContent);

    expect(held).toEqual([
      `30 November 2026${COUNTS_FOR_REMINDERS}`,
      "14 December 2026",
      "10 June 2026",
    ]);
  });

  it("marks only the top entry as the one reminders go by", () => {
    renderWithRouter(<WorkshopTable workshops={LATE_RECORDED_WORKSHOPS.workshops} />);

    expect(screen.getAllByText(COUNTS_FOR_REMINDERS)).toHaveLength(1);
  });

  it("shows the next due by day, who recorded each and when", () => {
    renderWithRouter(<WorkshopTable workshops={LATE_RECORDED_WORKSHOPS.workshops} />);

    const [top, second] = bodyRows();
    if (!top || !second) throw new Error("The sample has three workshops");

    expect(within(top).getByText("None given")).toBeVisible();
    expect(within(second).getByText("1 June 2027")).toBeVisible();
    expect(within(top).getByText("Dr Anita Patel")).toBeVisible();
    expect(within(top).getByText(/20 Dec 2026/)).toBeVisible();
  });

  it("offers Record a workshop to the person who may record one", async () => {
    const user = userEvent.setup();
    const onRecord = vi.fn();
    renderWithRouter(
      <WorkshopTable workshops={LATE_RECORDED_WORKSHOPS.workshops} onRecord={onRecord} />,
    );

    await user.click(screen.getByRole("button", { name: "Record a workshop" }));

    expect(onRecord).toHaveBeenCalledTimes(1);
  });

  it("offers nothing to anyone else", () => {
    renderWithRouter(<WorkshopTable workshops={LATE_RECORDED_WORKSHOPS.workshops} />);

    expect(screen.queryByRole("button", { name: "Record a workshop" })).toBeNull();
  });

  it("offers a card to record the first, when none is recorded", async () => {
    const user = userEvent.setup();
    const onRecord = vi.fn();
    renderWithRouter(<WorkshopTable workshops={[]} onRecord={onRecord} />);

    expect(screen.getByText("No workshop recorded yet")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Record a workshop" }));

    expect(onRecord).toHaveBeenCalledTimes(1);
  });

  it("says none is recorded to a reader who may not record one", () => {
    renderWithRouter(<WorkshopTable workshops={[]} />);

    expect(screen.getByText("No workshop recorded yet.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Record a workshop" })).toBeNull();
  });
});
