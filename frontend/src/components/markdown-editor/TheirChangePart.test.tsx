import fs from "node:fs";
import path from "node:path";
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
    renderWithMantine(<TheirChangePart author={SAMPLE_OKAFOR} deletion />);

    expect(
      screen.getByRole("group", { name: /^Deleted by Joseph Okafor, / }),
    ).toBeInTheDocument();
  });

  it("shows what was deleted, struck through, and says it is gone", () => {
    renderWithMantine(
      <TheirChangePart
        author={SAMPLE_OKAFOR}
        deletion
        deleted={["See the hazard log.", "Ask the safety officer."]}
      />,
    );

    const group = screen.getByRole("group", { name: /^Deleted by Joseph Okafor, / });
    const deleted = screen.getByTestId("deleted-text");

    expect(group).toHaveTextContent("This text is no longer in the document.");
    expect(deleted.tagName).toBe("DEL");
    expect(deleted).toHaveTextContent("See the hazard log.");
    expect(deleted).toHaveTextContent("Ask the safety officer.");
  });

  it("strikes the deleted text through in the info colour's text shade", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "TheirChangePart.module.css"),
      "utf-8",
    );

    expect(css).toMatch(/\.deleted\s*{[^}]*text-decoration-line:\s*line-through;/);
    expect(css).toMatch(/\.deleted\s*{[^}]*text-decoration-color:\s*var\(--info-text-color\);/);
  });

  it("says nothing more for a deletion with no text to show", () => {
    renderWithMantine(<TheirChangePart author={SAMPLE_OKAFOR} deletion />);

    expect(screen.queryByTestId("deleted-text")).not.toBeInTheDocument();
    expect(
      screen.queryByText("This text is no longer in the document."),
    ).not.toBeInTheDocument();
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
    renderWithMantine(<TheirChangePart author={null} deletion />);

    expect(
      screen.getByRole("group", { name: "A part was deleted here since you opened it" }),
    ).toBeInTheDocument();
  });
});
