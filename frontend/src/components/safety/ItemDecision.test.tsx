/**
 * ItemDecision tests: the CSO's decision on one supplier item.
 */

import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXCLUSION,
  SAMPLE_PROMOTION,
  SAMPLE_UNREADABLE,
} from "@/test/safetyFile";
import type { DecisionInput } from "@/lib/safety";
import ItemDecision, { NOTHING_COPIED, type ItemDecisionProps } from "./ItemDecision";

const HAZARDS = [
  { id: "HAZ-001", title: "Severe reading is not escalated" },
  { id: "HAZ-002", title: "Another patient's record is shown" },
];

function renderDecision(overrides: Partial<ItemDecisionProps> = {}) {
  const onDecide = vi.fn<(input: DecisionInput) => void>();
  const onPromote = vi.fn<() => void>();

  renderWithMantine(
    <ItemDecision
      item={SAMPLE_CANDIDATE}
      canDecide
      latest
      hazards={HAZARDS}
      onDecide={onDecide}
      onPromote={onPromote}
      {...overrides}
    />,
  );

  return { onDecide, onPromote };
}

describe("ItemDecision", () => {
  it("opens the form for a new hazard, sending nothing itself", async () => {
    const { onDecide, onPromote } = renderDecision();

    await userEvent.click(screen.getByLabelText("Add it to the hazard log as a new hazard"));
    // The add form explains what is filled in, so the choice needs no note of its own.
    expect(screen.queryByText(/carried over/)).toBeNull();
    // A row Turva read is drafted from its words, so the nothing-copied line is not shown.
    expect(screen.queryByText(NOTHING_COPIED)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

    expect(onPromote).toHaveBeenCalledOnce();
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("links the row to every hazard chosen", async () => {
    const { onDecide } = renderDecision();

    await userEvent.click(screen.getByLabelText("Link it to hazards already in the log"));
    const combobox = screen.getByRole("combobox", { name: "The hazards that cover it" });
    await userEvent.click(combobox);
    await userEvent.click(
      await screen.findByRole("option", { name: "HAZ-001: Severe reading is not escalated" }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "HAZ-002: Another patient's record is shown" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(onDecide).toHaveBeenCalledExactlyOnceWith({
      item: "C-001",
      decision: "linked",
      hazards: ["HAZ-001", "HAZ-002"],
    });
  });

  it("asks for the hazards before linking", async () => {
    const { onDecide } = renderDecision();

    await userEvent.click(screen.getByLabelText("Link it to hazards already in the log"));
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(screen.getByText("Choose the hazards that cover this row.")).toBeInTheDocument();
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("leaves a row out only with a reason", async () => {
    const { onDecide } = renderDecision();

    await userEvent.click(screen.getByLabelText("Leave it out, with a reason"));
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));
    expect(screen.getByText("Say why this row is left out.")).toBeInTheDocument();

    await userEvent.type(
      screen.getByLabelText("Why it does not apply to this deployment"),
      "  Not enabled here.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(onDecide).toHaveBeenCalledExactlyOnceWith({
      item: "C-001",
      decision: "excluded",
      reason: "  Not enabled here.",
    });
  });

  it("asks what happens before recording anything", async () => {
    const { onDecide, onPromote } = renderDecision();

    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(screen.getByText("Choose what happens to this row.")).toBeInTheDocument();
    expect(onDecide).not.toHaveBeenCalled();
    expect(onPromote).not.toHaveBeenCalled();
  });

  it("offers an unreadable item the same three choices, saying nothing is copied", async () => {
    const { onDecide, onPromote } = renderDecision({ item: SAMPLE_UNREADABLE });

    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("value"))).toEqual([
      "promoted",
      "linked",
      "excluded",
    ]);
    expect(
      screen.getByRole("radio", { name: "Add it to the hazard log as a new hazard" }),
    ).toHaveAccessibleDescription(NOTHING_COPIED);
    expect(screen.queryByRole("button", { name: "Acknowledge it" })).toBeNull();

    await userEvent.click(screen.getByLabelText("Add it to the hazard log as a new hazard"));
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

    expect(onPromote).toHaveBeenCalledOnce();
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("leaves an unreadable item out only with a reason", async () => {
    const { onDecide } = renderDecision({ item: SAMPLE_UNREADABLE });

    await userEvent.click(screen.getByLabelText("Leave it out, with a reason"));
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));
    expect(screen.getByText("Say why this row is left out.")).toBeInTheDocument();

    await userEvent.type(
      screen.getByLabelText("Why it is left out"),
      "Heading material, not a hazard.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(onDecide).toHaveBeenCalledExactlyOnceWith({
      item: "U-001",
      decision: "excluded",
      reason: "Heading material, not a hazard.",
    });
  });

  it("lets a row already added give another hazard", async () => {
    const { onPromote } = renderDecision({ standing: SAMPLE_PROMOTION });

    await userEvent.click(
      screen.getByRole("button", { name: "Add another hazard from C-001" }),
    );

    expect(onPromote).toHaveBeenCalledOnce();
  });

  it("puts each action on a standing decision in its own card, inside the decision", () => {
    renderDecision({ standing: SAMPLE_PROMOTION });

    const decision = screen.getByTestId("decision-C-001");
    const another = screen.getByRole("button", { name: "Add another hazard from C-001" });
    const change = screen.getByRole("button", { name: "Change this decision" });

    expect(decision).toContainElement(another);
    expect(decision).toContainElement(change);
    const anotherCard = another.closest(".mantine-Card-root");
    expect(anotherCard).not.toBe(decision);
    expect(anotherCard).not.toBeNull();
    expect(change.closest(".mantine-Card-root")).not.toBeNull();
    expect(anotherCard).not.toBe(change.closest(".mantine-Card-root"));
    expect(screen.getByRole("heading", { name: "Add another hazard" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Change the decision" })).toBeInTheDocument();
  });

  it("offers another hazard only on a promotion the team can still decide", () => {
    renderDecision({ standing: SAMPLE_EXCLUSION });
    expect(screen.queryByRole("button", { name: /Add another hazard/ })).toBeNull();
  });

  it("says an unreadable item's hazards were written by the CSO, copying nothing", () => {
    renderDecision({
      item: SAMPLE_UNREADABLE,
      standing: {
        item: "U-001",
        decision: "promoted",
        hazards: ["HAZ-005", "HAZ-006"],
        opened_version: "a".repeat(40),
      },
    });

    expect(
      screen.getByText(
        "Added to the hazard log as HAZ-005 and HAZ-006, written by the CSO from the supplier's row. Nothing was copied from it.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Add another hazard from U-001" }),
    ).toBeInTheDocument();
  });

  it("shows a standing decision, and revokes it only with a reason", async () => {
    const { onDecide } = renderDecision({ standing: SAMPLE_EXCLUSION, item: SAMPLE_CANDIDATE });

    expect(
      screen.getByText("Left out of the hazard log. Why: A note between rows, not a hazard."),
    ).toBeInTheDocument();
    // Nothing about revoking shows until it is asked for
    expect(screen.queryByLabelText("Why you are changing this decision")).toBeNull();
    expect(screen.queryByRole("button", { name: "Revoke this decision" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Change this decision" }));
    expect(screen.getByLabelText("Why you are changing this decision")).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Revoke this decision" }));
    expect(screen.getByText("Say why you are changing this decision.")).toBeInTheDocument();

    await userEvent.type(
      screen.getByLabelText("Why you are changing this decision"),
      "It is a hazard.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Revoke this decision" }));

    expect(onDecide).toHaveBeenCalledExactlyOnceWith({
      item: "C-001",
      decision: "revoked",
      reason: "It is a hazard.",
    });
  });

  it("closes the change again, clearing the reason, when the decision is kept", async () => {
    const { onDecide } = renderDecision({ standing: SAMPLE_EXCLUSION, item: SAMPLE_CANDIDATE });

    await userEvent.click(screen.getByRole("button", { name: "Change this decision" }));
    await userEvent.type(screen.getByLabelText("Why you are changing this decision"), "Draft");
    await userEvent.click(screen.getByRole("button", { name: "Keep this decision" }));

    expect(screen.queryByLabelText("Why you are changing this decision")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Change this decision" }));
    expect(screen.getByLabelText("Why you are changing this decision")).toHaveValue("");
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("shows someone outside the team the decision and no controls", () => {
    renderDecision({ canDecide: false, standing: SAMPLE_PROMOTION });

    expect(
      screen.getByText("Added to the hazard log as HAZ-004, checked and scored by the CSO."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers no decision on a reading that is no longer the latest", () => {
    renderDecision({ latest: false });

    expect(screen.getByText(/decided on the newer extraction/)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("holds the button, not the draft, while a decision is saving", async () => {
    const { onDecide } = renderDecision({ saving: true });

    // The draft stays editable while it is sent, as on every form (TH-013).
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeEnabled();
    await userEvent.click(screen.getByLabelText("Leave it out, with a reason"));
    await userEvent.type(screen.getByLabelText(/^Why it does not apply/), "Not used here.");
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(onDecide).not.toHaveBeenCalled();
  });

  it("holds every control once a decision is recorded from the draft", async () => {
    const { onDecide } = renderDecision({ readOnly: true });

    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(onDecide).not.toHaveBeenCalled();
  });

  it("holds changing a recorded decision once one is recorded from the draft", () => {
    renderDecision({ standing: SAMPLE_EXCLUSION, readOnly: true });

    expect(screen.getByRole("button", { name: "Change this decision" })).toBeDisabled();
  });
});

describe("telling the page when there is a draft", () => {
  it("says nothing as it opens", () => {
    const onDraftChange = vi.fn<(changed: boolean) => void>();

    renderDecision({ onDraftChange });

    expect(onDraftChange).not.toHaveBeenCalled();
  });

  it("counts a choice, and a reason, as a draft", async () => {
    const onDraftChange = vi.fn<(changed: boolean) => void>();

    renderDecision({ onDraftChange });
    await userEvent.click(screen.getByLabelText("Leave it out, with a reason"));
    expect(onDraftChange).toHaveBeenLastCalledWith(true);

    await userEvent.type(screen.getByLabelText(/^Why it does not apply/), "x");
    expect(onDraftChange).toHaveBeenLastCalledWith(true);
  });

  it("counts a reason to revoke as a draft, and none once it is kept", async () => {
    const onDraftChange = vi.fn<(changed: boolean) => void>();

    renderDecision({ standing: SAMPLE_EXCLUSION, onDraftChange });
    await userEvent.click(screen.getByRole("button", { name: "Change this decision" }));
    expect(onDraftChange).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText("Why you are changing this decision"), "x");
    expect(onDraftChange).toHaveBeenLastCalledWith(true);

    await userEvent.click(screen.getByRole("button", { name: "Keep this decision" }));
    expect(onDraftChange).toHaveBeenLastCalledWith(false);
  });

  it("says nothing more on a render that changes nothing", async () => {
    const onDraftChange = vi.fn<(changed: boolean) => void>();
    const props = {
      item: SAMPLE_CANDIDATE,
      canDecide: true,
      latest: true,
      hazards: HAZARDS,
      onDecide: vi.fn(),
      onPromote: vi.fn(),
      onDraftChange,
    };
    const { rerender } = renderWithMantine(<ItemDecision {...props} />);

    await userEvent.click(screen.getByLabelText("Leave it out, with a reason"));
    const calls = onDraftChange.mock.calls.length;
    rerender(<ItemDecision {...props} saving />);

    expect(onDraftChange).toHaveBeenCalledTimes(calls);
  });
});
