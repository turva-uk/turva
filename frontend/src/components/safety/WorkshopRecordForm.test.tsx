/**
 * WorkshopRecordForm tests: the day held is required and cannot be after
 * today, the next due by day is optional and must come after it, the
 * title and attendees are optional, Other asks for anyone else's names,
 * a refusal keeps what was typed, and Cancel leaves without sending (ADR 0019).
 */

import { describe, expect, it, vi } from "vitest";
import { act, screen, waitFor } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import userEvent from "@testing-library/user-event";

import type { NarrativeParts } from "@/api/types";
import type { FormSubmitResult } from "@/components/form/Form";
import { renderWithRouter } from "@/test/test-utils";
import WorkshopRecordForm, { type WorkshopValues } from "./WorkshopRecordForm";
import { OTHER_ATTENDEES } from "./workshopText";

const TODAY = "2026-12-23";

/** What the form sends with only the days given. */
const DAYS_ONLY = { title: "", attendees: [], attendees_other: "", minutes_changed: false };

const recorded: FormSubmitResult<WorkshopValues> = {
  state: "success",
  message: { title: "Workshop recorded", description: "Held on 20 December 2026." },
};

function renderForm(onSubmit = vi.fn().mockResolvedValue(recorded), minutes?: NarrativeParts) {
  const onSuccess = vi.fn();
  const onCancel = vi.fn();
  renderWithRouter(
    <WorkshopRecordForm
      onSubmit={onSubmit}
      onSuccess={onSuccess}
      onCancel={onCancel}
      today={TODAY}
      attendeeNames={["Fictional Anita Patel", "Fictional Sam Okafor"]}
      minutes={minutes}
    />,
    { routePath: "/" },
  );

  return { onSubmit, onSuccess, onCancel };
}

/** Types a paragraph at the start of the minutes' editor. */
function typeMinutes(words: string) {
  act(() => {
    const dom = document.querySelector(".ProseMirror");

    if (dom === null || !("editor" in dom) || !(dom.editor instanceof Editor)) {
      throw new Error("No editor on the page");
    }
    dom.editor.commands.insertContentAt(0, {
      type: "paragraph",
      content: [{ type: "text", text: words }],
    });
  });
}

async function typeDay(user: ReturnType<typeof userEvent.setup>, label: RegExp, day: string) {
  const field = screen.getByLabelText(label);
  await user.clear(field);
  await user.type(field, day);
  await user.tab();
}

describe("WorkshopRecordForm", () => {
  it("sends the day held, with no due date when none is given, then moves on", async () => {
    const user = userEvent.setup();
    const { onSubmit, onSuccess } = renderForm();

    await typeDay(user, /Held on/, "20/12/2026");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        held_on: "2026-12-20",
        next_due_by: "",
        ...DAYS_ONLY,
      }),
    );
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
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
        ...DAYS_ONLY,
      }),
    );
  });

  it("asks for no reason", () => {
    renderForm();

    expect(screen.queryByRole("combobox", { name: "Reason" })).toBeNull();
  });

  it("sends a title, and the members chosen with Other and the names typed for it", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await typeDay(user, /Held on/, "20/12/2026");
    await user.type(screen.getByRole("textbox", { name: "Title" }), "Go-live hazard workshop");
    await user.click(screen.getByRole("combobox", { name: "Attendees" }));
    await user.click(await screen.findByRole("option", { name: "Fictional Sam Okafor" }));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    await user.type(
      screen.getByRole("textbox", { name: /Other attendees/ }),
      "Fictional Visitor, Fictional Guest",
    );
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        held_on: "2026-12-20",
        next_due_by: "",
        title: "Go-live hazard workshop",
        attendees: ["Fictional Sam Okafor", OTHER_ATTENDEES],
        attendees_other: "Fictional Visitor, Fictional Guest",
        minutes_changed: false,
      }),
    );
  });

  it("offers only members until Other is chosen", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole("combobox", { name: "Attendees" }));
    await user.type(screen.getByRole("combobox", { name: "Attendees" }), "Fictional Visitor");

    expect(screen.queryByRole("option", { name: "Fictional Visitor" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: /Other attendees/ })).toBeNull();
  });

  it("asks for other names once Other is chosen, and sends nothing without them", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await typeDay(user, /Held on/, "20/12/2026");

    await user.click(screen.getByRole("combobox", { name: "Attendees" }));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    await user.type(screen.getByRole("textbox", { name: /Other attendees/ }), " , ");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(await screen.findByText("Name who else attended, or take Other off.")).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("closes the attendee list when Other is chosen, so its field shows", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole("combobox", { name: "Attendees" }));
    await user.click(await screen.findByRole("option", { name: "Other" }));

    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(screen.getByRole("textbox", { name: /Other attendees/ })).toBeVisible();
  });

  it("records once Other is taken off again, without asking for other names", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await typeDay(user, /Held on/, "20/12/2026");

    await user.click(screen.getByRole("combobox", { name: "Attendees" }));
    await user.click(await screen.findByRole("option", { name: "Fictional Sam Okafor" }));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    // Choosing Other closes the list, so it is opened again to take Other off.
    await user.click(screen.getByRole("combobox", { name: "Attendees" }));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("textbox", { name: /Other attendees/ })).toBeNull();
    expect(screen.queryByText("Name who else attended, or take Other off.")).toBeNull();
  });

  it("refuses an other attendee's name over 200 characters beside it", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await typeDay(user, /Held on/, "20/12/2026");

    await user.click(screen.getByRole("combobox", { name: "Attendees" }));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    await user.click(screen.getByRole("textbox", { name: /Other attendees/ }));
    await user.paste(`Fictional Guest, ${"a".repeat(201)}`);
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(await screen.findByText("Keep each name to 200 characters.")).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("refuses a title over 120 characters beside it", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await typeDay(user, /Held on/, "20/12/2026");

    await user.click(screen.getByRole("textbox", { name: "Title" }));
    await user.paste("x".repeat(121));
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(await screen.findByText("Keep the title to 120 characters.")).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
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

  it("refuses a due date more than 2 years after the day held, beside its field", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await typeDay(user, /Held on/, "20/12/2026");
    await typeDay(user, /Next workshop due by/, "21/12/2028");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(
      await screen.findByText(
        "The next workshop must be due within 2 years of the day this one was held.",
      ),
    ).toBeVisible();
    expect(screen.getByText(/Please check the highlighted fields/)).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("21 December 2028")).toBeInTheDocument();
  });

  it("counts 2 years from 29 February as 28 February", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await typeDay(user, /Held on/, "29/02/2024");
    await typeDay(user, /Next workshop due by/, "01/03/2026");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(
      await screen.findByText(
        "The next workshop must be due within 2 years of the day this one was held.",
      ),
    ).toBeVisible();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("records a due date exactly 2 years after the day held", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();

    await typeDay(user, /Held on/, "20/12/2026");
    await typeDay(user, /Next workshop due by/, "20/12/2028");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ next_due_by: "2028-12-20" });
  });

  it("keeps the dates and says why when the server refuses them", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue({
      state: "error",
      message: { title: "Not recorded", description: "Somebody changed this safety file." },
    } satisfies FormSubmitResult<WorkshopValues>);
    const { onSuccess } = renderForm(onSubmit);

    await typeDay(user, /Held on/, "20/12/2026");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Not recorded");
    expect(screen.getByDisplayValue("20 December 2026")).toBeInTheDocument();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it("warns against patient data above the minutes", async () => {
    renderForm();

    expect(await screen.findByRole("textbox", { name: "Minutes" })).toBeVisible();
    expect(screen.getByText("Do not enter patient data")).toBeVisible();
  });

  it("sends no minutes when none were written", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await screen.findByRole("textbox", { name: "Minutes" });

    await typeDay(user, /Held on/, "20/12/2026");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]).toHaveLength(1);
  });

  it("sends the minutes part by part once something is written in them", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await screen.findByRole("textbox", { name: "Minutes" });

    await typeDay(user, /Held on/, "20/12/2026");
    typeMinutes("Two hazards found.");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]?.[0]).toMatchObject({ minutes_changed: true });
    expect(onSubmit.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({ text: "Two hazards found." }),
    ]);
  });

  it("says why when the minutes cannot be written here, and records without them", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm(vi.fn().mockResolvedValue(recorded), {
      blocks: null,
      unavailable: "Turva cannot read this file's site settings.",
    });

    expect(screen.getByText("Turva cannot read this file's site settings.")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Minutes" })).toBeNull();
    await typeDay(user, /Held on/, "20/12/2026");
    await user.click(screen.getByRole("button", { name: "Record workshop" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0]).toHaveLength(1);
  });

  it("goes back on Cancel without sending", async () => {
    const user = userEvent.setup();
    const { onSubmit, onCancel } = renderForm();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
