/**
 * WorkshopRecordForm tests: the pop-up is named by its title, the day held
 * is required and cannot be after today, the next due by day is optional
 * and must come after it, a refusal keeps the dates as typed, and a
 * recorded workshop is said in the pop-up (ADR 0018).
 */

import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { FormSubmitResult } from "@/components/form/Form";
import { renderWithMantine } from "@/test/test-utils";
import WorkshopRecordForm, { type WorkshopValues } from "./WorkshopRecordForm";

const TODAY = "2026-12-23";

const recorded: FormSubmitResult<WorkshopValues> = {
  state: "success",
  message: { title: "Workshop recorded", description: "Held on 20 December 2026." },
};

function renderForm(onSubmit = vi.fn().mockResolvedValue(recorded)) {
  const onClose = vi.fn();
  renderWithMantine(
    <WorkshopRecordForm opened onClose={onClose} onSubmit={onSubmit} today={TODAY} />,
  );

  return { onSubmit, onClose };
}

async function typeDay(user: ReturnType<typeof userEvent.setup>, label: RegExp, day: string) {
  const field = screen.getByLabelText(label);
  await user.clear(field);
  await user.type(field, day);
  await user.tab();
}

describe("WorkshopRecordForm", () => {
  it("opens as a pop-up named Record a workshop", () => {
    renderForm();

    expect(screen.getByRole("dialog", { name: "Record a workshop" })).toBeVisible();
  });

  it("sends the day held, with no due date when none is given, then says it was recorded", async () => {
    const user = userEvent.setup();
    const { onSubmit, onClose } = renderForm();

    await typeDay(user, /Held on/, "20/12/2026");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({ held_on: "2026-12-20", next_due_by: "" }),
    );
    expect(await screen.findByText("Workshop recorded")).toBeVisible();
    expect(screen.getByText("Held on 20 December 2026.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sends the next due date when one is given", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await typeDay(user, /Held on/, "20/12/2026");
    await typeDay(user, /Next workshop due by/, "01/06/2027");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        held_on: "2026-12-20",
        next_due_by: "2027-06-01",
      }),
    );
  });

  it("sends nothing without the day held, and says so beside the field", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(await screen.findByText("Enter the day the workshop was held.")).toBeVisible();
    expect(screen.getByText(/Please check the highlighted fields/)).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("refuses a due date no longer after the day held, and keeps both dates", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await typeDay(user, /Held on/, "20/12/2026");
    await typeDay(user, /Next workshop due by/, "21/12/2026");
    await typeDay(user, /Held on/, "22/12/2026");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(
      await screen.findByText("The next workshop must be due after the day this one was held."),
    ).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("22 December 2026")).toBeInTheDocument();
    expect(screen.getByDisplayValue("21 December 2026")).toBeInTheDocument();
  });

  it("keeps the dates and says why when the server refuses them", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({
      state: "error",
      message: { title: "Not recorded", description: "Somebody changed this safety file." },
    } satisfies FormSubmitResult<WorkshopValues>);
    const { onClose } = renderForm(onSubmit);

    await typeDay(user, /Held on/, "20/12/2026");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Not recorded");
    expect(screen.getByDisplayValue("20 December 2026")).toBeInTheDocument();
    expect(screen.queryByText("Workshop recorded")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes on Cancel without sending", async () => {
    const user = userEvent.setup();
    const { onSubmit, onClose } = renderForm();

    await typeDay(user, /Held on/, "20/12/2026");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
