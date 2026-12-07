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
import ItemDecision, { type ItemDecisionProps } from "./ItemDecision";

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
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

    expect(onPromote).toHaveBeenCalledOnce();
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("links the row to the hazard chosen", async () => {
    const { onDecide } = renderDecision();

    await userEvent.click(screen.getByLabelText("Link it to a hazard already in the log"));
    await userEvent.click(screen.getByRole("combobox", { name: "The hazard that covers it" }));
    await userEvent.click(
      await screen.findByRole("option", { name: "HAZ-001: Severe reading is not escalated" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(onDecide).toHaveBeenCalledExactlyOnceWith({
      item: "C-001",
      decision: "linked",
      hazard: "HAZ-001",
    });
  });

  it("asks for the hazard before linking", async () => {
    const { onDecide } = renderDecision();

    await userEvent.click(screen.getByLabelText("Link it to a hazard already in the log"));
    await userEvent.click(screen.getByRole("button", { name: "Save this decision" }));

    expect(screen.getByText("Choose the hazard that covers this row.")).toBeInTheDocument();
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

  it("acknowledges an unreadable item with a note and the hazards transcribed from it", async () => {
    const { onDecide } = renderDecision({ item: SAMPLE_UNREADABLE });

    expect(screen.queryByLabelText("Leave it out, with a reason")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Acknowledge it" }));
    expect(
      screen.getByText("Say what you checked before acknowledging it."),
    ).toBeInTheDocument();

    await userEvent.type(
      screen.getByLabelText("What you checked in the supplier's document"),
      "Two hazards, transcribed by hand.",
    );
    await userEvent.click(
      screen.getByRole("combobox", { name: "Hazards you transcribed by hand from it" }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "HAZ-002: Another patient's record is shown" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Acknowledge it" }));

    expect(onDecide).toHaveBeenCalledExactlyOnceWith({
      item: "U-001",
      decision: "acknowledged",
      reason: "Two hazards, transcribed by hand.",
      hazards: ["HAZ-002"],
    });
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

  it("holds every control while a decision is saving", () => {
    renderDecision({ saving: true });

    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
  });
});
