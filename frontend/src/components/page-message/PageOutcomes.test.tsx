/**
 * PageOutcomes Tests
 *
 * A group of messages goes under the page's title whole, in the order it
 * is written, whatever order its cards appear in, and keeps a link written
 * after a card beside it.
 */

import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { FormStatus } from "@/components/form/Form";
import { BodyText, PageHeader } from "@/components/typography";
import { expectDirectlyBelowTitle, renderWithRouter } from "@/test/test-utils";

import PageOutcomes from "./PageOutcomes";

/** A page whose second card shows first, and whose first card shows on a press. */
function PageWithTwoCards() {
  const [problems, setProblems] = useState(false);

  return (
    <>
      <PageHeader title="Clinical risk management plan" />
      <BodyText>The plan&apos;s parts.</BodyText>
      <PageOutcomes>
        {problems && (
          <FormStatus
            variant="validation_error"
            title="Please check the highlighted parts"
            description="1 part needs attention."
          />
        )}
        <FormStatus
          variant="error"
          title="Nothing was saved"
          description="Somebody saved first."
        />
        <a href="/latest">Open the latest version</a>
      </PageOutcomes>
      <button type="button" onClick={() => setProblems(true)}>
        Save
      </button>
    </>
  );
}

describe("PageOutcomes", () => {
  it("shows its cards under the title in the order written, not the order they appeared", async () => {
    const user = userEvent.setup();
    renderWithRouter(<PageWithTwoCards />, { routePath: "/" });

    await user.click(screen.getByRole("button", { name: "Save" }));

    const [first, second] = screen.getAllByTestId("form-status");
    if (!first || !second) throw new Error("Two cards were expected");
    expect(first).toHaveTextContent("Please check the highlighted parts");
    expect(second).toHaveTextContent("Nothing was saved");
    expectDirectlyBelowTitle(first);
  });

  it("keeps a link written after a card beside it, under the title", () => {
    renderWithRouter(<PageWithTwoCards />, { routePath: "/" });

    const card = screen.getByTestId("form-status");

    expectDirectlyBelowTitle(card);
    expect(card.nextElementSibling).toBe(
      screen.getByRole("link", { name: "Open the latest version" }),
    );
  });

  it("shows where it is written outside a page", () => {
    renderWithRouter(
      <PageOutcomes>
        <FormStatus variant="success" title="Saved" />
      </PageOutcomes>,
    );

    expect(screen.getByTestId("form-status")).toHaveTextContent("Saved");
  });
});
