/**
 * EditorIntegrityAlert Component Tests
 *
 * Each failure is an alert that takes focus, says what happened and what
 * to do, and never offers a way to save anyway.
 */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DRAFT_KEPT } from "@/components/form/Form/FormStatus";
import { renderWithMantine } from "@/test/test-utils";
import EditorIntegrityAlert, { CANNOT_OPEN, NEXT_STEP } from "./EditorIntegrityAlert";

describe("EditorIntegrityAlert", () => {
  it("says a document that cannot be opened was not opened, and who to ask", () => {
    renderWithMantine(<EditorIntegrityAlert failure={{ kind: "cannot-open" }} />);

    const alert = screen.getByRole("alert");

    expect(alert).toHaveTextContent("This document cannot be edited");
    expect(alert).toHaveTextContent(CANNOT_OPEN);
    expect(alert).toHaveFocus();
  });

  it("says nothing was saved, why, which parts, that the draft is kept, and what to do", () => {
    renderWithMantine(
      <EditorIntegrityAlert
        failure={{
          kind: "not-saved",
          detail:
            "Nothing was saved. A part you changed holds HTML, which Turva does not show.",
          parts: ["Part 3", "Part 5"],
        }}
      />,
    );

    const alert = screen.getByRole("alert");

    expect(alert).toHaveFocus();
    expect(alert).toHaveTextContent(
      "Nothing was saved" +
        "A part you changed holds HTML, which Turva does not show. " +
        "The parts concerned: Part 3, Part 5. " +
        `${NEXT_STEP} ${DRAFT_KEPT}`,
    );
  });

  it("leaves out the parts when the refusal named none", () => {
    renderWithMantine(
      <EditorIntegrityAlert
        failure={{ kind: "not-saved", detail: "The document would be too large." }}
      />,
    );

    expect(screen.getByRole("alert")).not.toHaveTextContent("The parts concerned");
    expect(screen.getByRole("alert")).toHaveTextContent("The document would be too large.");
  });

  it("adds no general advice when the reason already says how to put it right", () => {
    renderWithMantine(
      <EditorIntegrityAlert
        failure={{
          kind: "not-saved",
          detail:
            "Nothing was saved. A list has an empty bullet. Type in the bullet or remove it, then save again.",
          saysWhatToDo: true,
        }}
      />,
    );

    const alert = screen.getByRole("alert");

    expect(alert).not.toHaveTextContent(NEXT_STEP);
    expect(alert).toHaveTextContent(
      "Nothing was saved" +
        "A list has an empty bullet. Type in the bullet or remove it, then save again. " +
        DRAFT_KEPT,
    );
  });

  it("takes focus again for a second refusal while the first still shows", () => {
    const { rerender } = renderWithMantine(
      <>
        <button type="button">Save</button>
        <EditorIntegrityAlert
          failure={{ kind: "not-saved", detail: "First.", parts: ["Part 1"] }}
        />
      </>,
    );
    screen.getByRole("button", { name: "Save" }).focus();

    rerender(
      <>
        <button type="button">Save</button>
        <EditorIntegrityAlert
          failure={{ kind: "not-saved", detail: "Second.", parts: ["Part 2"] }}
        />
      </>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Second.");
    expect(screen.getByRole("alert")).toHaveFocus();
  });

  it.each([
    { kind: "cannot-open" } as const,
    { kind: "not-saved", detail: "Nothing was saved.", parts: ["Part 1"] } as const,
  ])("never offers a way to save anyway: $kind", (failure) => {
    renderWithMantine(<EditorIntegrityAlert failure={failure} />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
