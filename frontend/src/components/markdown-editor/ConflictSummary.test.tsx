import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import ConflictSummary from "./ConflictSummary";
import { SAMPLE_OKAFOR, SAMPLE_PATEL } from "./sampleConflict";

describe("ConflictSummary", () => {
  it("names everyone who saved, and reads the count politely", () => {
    renderWithMantine(
      <ConflictSummary
        commits={[SAMPLE_OKAFOR, SAMPLE_PATEL, SAMPLE_OKAFOR]}
        undecided={2}
        onNextDecision={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        "Joseph Okafor and Dr Anita Patel saved newer versions while you were editing.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 parts still need your decision.");
  });

  it("moves to the next decision", async () => {
    const user = userEvent.setup();
    const next = vi.fn();

    renderWithMantine(
      <ConflictSummary commits={[SAMPLE_OKAFOR]} undecided={1} onNextDecision={next} />,
    );
    await user.click(screen.getByRole("button", { name: "Next decision" }));

    expect(screen.getByRole("status")).toHaveTextContent("1 part still needs your decision.");
    expect(next).toHaveBeenCalledOnce();
  });

  it("offers no Next decision once everything is decided", () => {
    renderWithMantine(
      <ConflictSummary commits={[SAMPLE_OKAFOR]} undecided={0} onNextDecision={vi.fn()} />,
    );

    expect(screen.queryByRole("button", { name: "Next decision" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Nothing of yours needs a decision.");
  });

  it("says the coloured notes are Turva's, not part of the document", () => {
    renderWithMantine(
      <ConflictSummary commits={[SAMPLE_OKAFOR]} undecided={1} onNextDecision={() => {}} />,
    );

    expect(
      screen.getByText("Coloured notes are from Turva. They are not part of the document."),
    ).toBeInTheDocument();
  });
});
