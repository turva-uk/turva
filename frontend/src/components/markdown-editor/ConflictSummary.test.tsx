import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import ConflictSummary from "./ConflictSummary";
import { SAMPLE_OKAFOR, SAMPLE_PATEL } from "./sampleConflict";

describe("ConflictSummary", () => {
  it("names everyone who saved, and reads the count politely", () => {
    renderWithMantine(
      <ConflictSummary commits={[SAMPLE_OKAFOR, SAMPLE_PATEL, SAMPLE_OKAFOR]} undecided={2} />,
    );

    expect(
      screen.getByText(
        "Joseph Okafor and Dr Anita Patel saved newer versions while you were editing.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("2 parts still need your decision.");
  });

  it("offers no button to jump between decisions, so the document is read in place", () => {
    renderWithMantine(<ConflictSummary commits={[SAMPLE_OKAFOR]} undecided={1} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("1 part still needs your decision.");
  });

  it("says nothing needs a decision once everything is decided", () => {
    renderWithMantine(<ConflictSummary commits={[SAMPLE_OKAFOR]} undecided={0} />);

    expect(screen.getByRole("status")).toHaveTextContent("Nothing of yours needs a decision.");
  });

  it("adds no note about the coloured cards", () => {
    renderWithMantine(<ConflictSummary commits={[SAMPLE_OKAFOR]} undecided={1} />);

    expect(screen.queryByText(/Coloured notes/)).not.toBeInTheDocument();
  });
});
