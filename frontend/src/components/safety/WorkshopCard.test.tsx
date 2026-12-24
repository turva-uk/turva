/**
 * WorkshopCard tests: the file's workshops on its overview (ADR 0019).
 */

import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { NO_WORKSHOPS, RECORDED_WORKSHOPS } from "@/test/safetyFile";
import { renderWithMantine } from "@/test/test-utils";
import WorkshopCard from "./WorkshopCard";
import { dayText, workshopSummary } from "./workshopText";

function renderCard(record: Pick<typeof NO_WORKSHOPS, "latest"> = NO_WORKSHOPS) {
  const onOpen = vi.fn();
  renderWithMantine(<WorkshopCard record={record} onOpen={onOpen} />);

  return { onOpen };
}

describe("WorkshopCard", () => {
  describe("What it says", () => {
    it("says when none is recorded", () => {
      renderCard();

      expect(screen.getByText("No workshop recorded yet.")).toBeVisible();
    });

    it("says when the last was held and when the next is due by", () => {
      renderCard(RECORDED_WORKSHOPS);

      expect(
        screen.getByText("Last workshop held on 14 December 2026. Next due by 1 June 2027."),
      ).toBeVisible();
    });

    it("leaves out the next when none was given", () => {
      const recordedLatest = RECORDED_WORKSHOPS.latest;
      if (!recordedLatest) throw new Error("The sample records a workshop");
      const latest = { ...recordedLatest, next_due_by: null };

      expect(workshopSummary({ latest })).toBe("Last workshop held on 14 December 2026.");
    });

    it("reads a day as a day, never shifted by a time zone", () => {
      expect(dayText("2027-03-28")).toBe("28 March 2027");
    });
  });

  describe("Opening the Workshops page", () => {
    it("opens it from the card's button, and records nothing on the card", async () => {
      const user = userEvent.setup();
      const { onOpen } = renderCard(RECORDED_WORKSHOPS);

      await user.click(screen.getByRole("button", { name: "Open workshops" }));

      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.queryByRole("button", { name: "Record a workshop" })).toBeNull();
    });
  });

  describe("When they could not be read", () => {
    it("says so as an error and offers nothing, so it never reads as none recorded", () => {
      renderWithMantine(
        <WorkshopCard
          record={{ latest: null }}
          error="The safety file is busy."
          onOpen={vi.fn()}
        />,
      );

      expect(screen.getByRole("alert")).toHaveTextContent("The safety file is busy.");
      expect(screen.queryByText("No workshop recorded yet.")).toBeNull();
      expect(screen.queryByRole("button")).toBeNull();
    });
  });
});
