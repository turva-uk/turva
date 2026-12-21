import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import { SAMPLE_OKAFOR } from "./sampleConflict";
import TheirChangePart from "./TheirChangePart";

describe("TheirChangePart", () => {
  it("names who last changed it, and when", () => {
    renderWithMantine(
      <TheirChangePart author={SAMPLE_OKAFOR}>Fictional text.</TheirChangePart>,
    );

    const group = screen.getByRole("group", { name: /^Changed by Joseph Okafor, / });

    expect(group).toHaveTextContent("Fictional text.");
    expect(group.querySelector("time")).toHaveAttribute("dateTime", SAMPLE_OKAFOR.committed_at);
  });

  it("says you, not your own name, for your own save elsewhere", () => {
    renderWithMantine(
      <TheirChangePart author={{ ...SAMPLE_OKAFOR, by_you: true }}>
        Fictional text.
      </TheirChangePart>,
    );

    expect(
      screen.getByRole("group", { name: /^Changed by you elsewhere, / }),
    ).toBeInTheDocument();
  });

  it("says plainly when Turva cannot say who", () => {
    renderWithMantine(<TheirChangePart author={null}>Fictional text.</TheirChangePart>);

    expect(
      screen.getByRole("group", { name: "Changed since you opened it" }),
    ).toBeInTheDocument();
  });

  it("labels a deletion where it was", () => {
    renderWithMantine(
      <TheirChangePart author={SAMPLE_OKAFOR} deletion deleted={["See the hazard log."]} />,
    );

    expect(
      screen.getByRole("group", { name: /^Deleted by Joseph Okafor, / }),
    ).toBeInTheDocument();
  });

  it("shows what was deleted, struck through, under a title saying it was deleted", () => {
    renderWithMantine(
      <TheirChangePart
        author={SAMPLE_OKAFOR}
        deletion
        deleted={["See the hazard log.", "Ask the safety officer."]}
      />,
    );

    const group = screen.getByRole("group", { name: /^Deleted by Joseph Okafor, / });
    // Each deleted part is struck on its own.
    const deleted = screen.getAllByTestId("deleted-text");

    // The title says it in words, so nothing more is added.
    expect(group).not.toHaveTextContent("no longer in the document");
    expect(deleted.map((each) => each.tagName)).toEqual(["DEL", "DEL"]);
    expect(deleted[0]).toHaveTextContent("See the hazard log.");
    expect(deleted[1]).toHaveTextContent("Ask the safety officer.");
  });

  it("shows what was deleted by somebody Turva cannot name", () => {
    renderWithMantine(
      <TheirChangePart author={null} deletion deleted={["See the hazard log."]} />,
    );

    expect(
      screen.getByRole("group", { name: "A part was deleted here since you opened it" }),
    ).toHaveTextContent("See the hazard log.");
  });

  it("labels a deletion by somebody Turva cannot name", () => {
    renderWithMantine(
      <TheirChangePart author={null} deletion deleted={["See the hazard log."]} />,
    );

    expect(
      screen.getByRole("group", { name: "A part was deleted here since you opened it" }),
    ).toBeInTheDocument();
  });
});
