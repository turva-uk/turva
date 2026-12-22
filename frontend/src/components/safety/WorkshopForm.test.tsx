import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import { SAMPLE_HAZARDS } from "@/test/safetyFile";
import type { Hazard } from "@/lib/safety";
import type { WorkshopFormProps } from "./WorkshopForm";
import WorkshopForm from "./WorkshopForm";

function renderForm(props: Partial<WorkshopFormProps> = {}) {
  const onSubmit = vi.fn<WorkshopFormProps["onSubmit"]>();
  const onCancel = vi.fn<WorkshopFormProps["onCancel"]>();
  const onProblems = vi.fn<NonNullable<WorkshopFormProps["onProblems"]>>();
  const form = (hazards: Hazard[]) => (
    <WorkshopForm
      hazards={hazards}
      today="2026-11-07"
      onSubmit={onSubmit}
      onCancel={onCancel}
      onProblems={onProblems}
      {...props}
    />
  );
  const { rerender } = renderWithMantine(form(SAMPLE_HAZARDS));

  return {
    onSubmit,
    onCancel,
    onProblems,
    // The file's hazards change while the form is open.
    withHazards: (hazards: Hazard[]) => rerender(form(hazards)),
  };
}

describe("WorkshopForm", () => {
  it("sends the attendees one per line", async () => {
    const { onSubmit } = renderForm();

    await userEvent.type(
      screen.getByLabelText(/Attendees/),
      "Dr Anita Patel, CSO{enter}Joseph Okafor, practice manager",
    );
    await userEvent.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(onSubmit).toHaveBeenCalledWith({
      held_on: "2026-11-07",
      attendees: ["Dr Anita Patel, CSO", "Joseph Okafor, practice manager"],
      hazards: [],
      notes: "",
    });
  });

  it("refuses a workshop with nobody at it, and counts it for the page", async () => {
    const { onSubmit, onProblems } = renderForm();

    await userEvent.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(screen.getByLabelText(/Attendees/)).toHaveAccessibleDescription(
      /Name at least one person who attended\./,
    );
    expect(onProblems).toHaveBeenCalledExactlyOnceWith(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("counts the problems again on every press", async () => {
    const { onProblems } = renderForm();
    const record = screen.getByRole("button", { name: "Record workshop" });

    await userEvent.click(record);
    await userEvent.click(record);

    expect(onProblems).toHaveBeenNthCalledWith(1, 1);
    expect(onProblems).toHaveBeenNthCalledWith(2, 1);
  });

  it("lets Record workshop be pressed while a hazard is unavailable, and sends nothing", async () => {
    const [first, ...rest] = SAMPLE_HAZARDS;
    if (!first) throw new Error("No sample hazard");
    const { onSubmit, onProblems, withHazards } = renderForm();
    await userEvent.type(screen.getByLabelText(/Attendees/), "Dr Anita Patel, CSO");
    await userEvent.click(screen.getByRole("combobox", { name: "Hazards it raised" }));
    await userEvent.click(
      await screen.findByRole("option", { name: `${first.id}: ${first.title}` }),
    );

    // The hazard leaves the file's list while the form is open.
    withHazards(rest);
    expect(screen.getByText("Selected hazards unavailable")).toBeInTheDocument();
    const record = screen.getByRole("button", { name: "Record workshop" });
    expect(record).toBeEnabled();
    expect(record).not.toHaveAttribute("aria-disabled", "true");
    await userEvent.click(record);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onProblems).toHaveBeenCalledExactlyOnceWith(1);
    expect(screen.getByText("Resolve the unavailable hazard selections.")).toBeVisible();
  });

  it("holds Record workshop while it is saving", () => {
    renderForm({ saving: true });

    expect(screen.getByRole("button", { name: /Record workshop/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("shows an error from the save", () => {
    renderForm({ error: "Somebody else saved this file" });

    expect(screen.getByText("Somebody else saved this file")).toBeInTheDocument();
  });
});
