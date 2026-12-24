/**
 * WorkshopDetail tests: every detail recorded shows, or that none was
 * given, the minutes are drawn or said to be missing, and only someone who
 * may edit is offered Write or Edit minutes (ADR 0019).
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  DETAILED_WORKSHOP,
  RECORDED_WORKSHOPS,
  SAMPLE_FILE,
  SAMPLE_MINUTES_READING,
} from "@/test/safetyFile";
import { renderWithRouter } from "@/test/test-utils";
import WorkshopDetail from "./WorkshopDetail";

const slug = SAMPLE_FILE.slug;

describe("WorkshopDetail", () => {
  it("shows every detail recorded and the minutes", () => {
    renderWithRouter(
      <WorkshopDetail
        workshop={DETAILED_WORKSHOP}
        minutes={SAMPLE_MINUTES_READING}
        slug={slug}
      />,
    );

    expect(screen.getByText("14 December 2026")).toBeVisible();
    expect(screen.getByText("1 June 2027")).toBeVisible();
    // A reason recorded before the form stopped asking for one is not shown.
    expect(screen.queryByText("Before first going live")).toBeNull();
    expect(screen.queryByText("Reason:")).toBeNull();
    expect(screen.getByText(/By Dr Anita Patel, 15 December 2026/)).toBeVisible();
    const attendees = within(screen.getByRole("region", { name: "Attendees" }));
    expect(attendees.getAllByRole("listitem").map((item) => item.textContent)).toEqual(
      DETAILED_WORKSHOP.attendees,
    );
    const minutes = within(screen.getByRole("region", { name: "Minutes" }));
    expect(minutes.getByRole("heading", { name: "Outcome" })).toBeVisible();
  });

  it("says what was not given, so it never reads as lost", () => {
    const dated = RECORDED_WORKSHOPS.workshops[0];
    if (!dated) throw new Error("The sample records one workshop");

    renderWithRouter(
      <WorkshopDetail workshop={{ ...dated, next_due_by: null }} minutes={null} slug={slug} />,
    );

    expect(screen.getAllByText("None given")).toHaveLength(1);
    expect(screen.getByText("None given.")).toBeVisible();
    expect(screen.getByText("No minutes written yet.")).toBeVisible();
  });

  it("offers Write minutes when there are none, to someone who may edit", async () => {
    const user = userEvent.setup();
    const onEditMinutes = vi.fn();
    renderWithRouter(
      <WorkshopDetail
        workshop={DETAILED_WORKSHOP}
        minutes={null}
        slug={slug}
        onEditMinutes={onEditMinutes}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Write minutes" }));

    expect(onEditMinutes).toHaveBeenCalledTimes(1);
  });

  it("offers Edit minutes once there are some", () => {
    renderWithRouter(
      <WorkshopDetail
        workshop={DETAILED_WORKSHOP}
        minutes={SAMPLE_MINUTES_READING}
        slug={slug}
        onEditMinutes={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Edit minutes" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Write minutes" })).toBeNull();
  });

  it("offers neither to a reader", () => {
    renderWithRouter(
      <WorkshopDetail
        workshop={DETAILED_WORKSHOP}
        minutes={SAMPLE_MINUTES_READING}
        slug={slug}
      />,
    );

    expect(screen.queryByRole("button", { name: /minutes/ })).toBeNull();
  });
});
