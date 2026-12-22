/**
 * useProblemsStatus Tests
 *
 * The count a form that keeps its own draft reports after a press that
 * found problems: the shared words, focus on every press, focus left alone
 * beneath a louder alert, and cleared by a save or by dismissing it.
 */

import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithMantine } from "@/test/test-utils";
import { problemsMessage } from "./problemsMessage";
import useProblemsStatus from "./useProblemsStatus";

function Page({ noun }: { noun?: "field" | "part" }) {
  const problems = useProblemsStatus(noun);

  return (
    <>
      {problems.status}
      <button type="button" onClick={() => problems.report(2)}>
        Save
      </button>
      <button type="button" onClick={() => problems.report(1, { takesFocus: false })}>
        Save beneath an alert
      </button>
      <button type="button" onClick={problems.clear}>
        Saved
      </button>
    </>
  );
}

describe("problemsMessage", () => {
  it("says how many fields need attention, one or many", () => {
    expect(problemsMessage(1)).toEqual({
      title: "Please check the highlighted fields",
      description: "1 field needs attention.",
    });
    expect(problemsMessage(3).description).toBe("3 fields need attention.");
  });

  it("says parts for a document", () => {
    expect(problemsMessage(2, "part")).toEqual({
      title: "Please check the highlighted parts",
      description: "2 parts need attention.",
    });
  });
});

describe("useProblemsStatus", () => {
  it("shows nothing until a press finds a problem", () => {
    renderWithMantine(<Page />);

    expect(screen.queryByTestId("form-status")).toBeNull();
  });

  it("shows the count as an alert and moves focus to it on every press", async () => {
    const user = userEvent.setup();
    renderWithMantine(<Page />);

    await user.click(screen.getByRole("button", { name: "Save" }));

    const status = screen.getByTestId("form-status");
    expect(status).toHaveAttribute("role", "alert");
    expect(status).toHaveTextContent("Please check the highlighted fields");
    expect(status).toHaveTextContent("2 fields need attention.");
    expect(status).toHaveFocus();

    // The same count again, with the message still showing.
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.getByTestId("form-status")).toHaveFocus());
  });

  it("leaves the focus alone beneath a louder alert", async () => {
    const user = userEvent.setup();
    renderWithMantine(<Page />);
    const button = screen.getByRole("button", { name: "Save beneath an alert" });

    await user.click(button);

    expect(screen.getByTestId("form-status")).toHaveTextContent("1 field needs attention.");
    expect(button).toHaveFocus();
  });

  it("says parts for a document", async () => {
    const user = userEvent.setup();
    renderWithMantine(<Page noun="part" />);

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByTestId("form-status")).toHaveTextContent(
      "Please check the highlighted parts2 parts need attention.",
    );
  });

  it("goes when cleared, as a save does, or when dismissed", async () => {
    const user = userEvent.setup();
    renderWithMantine(<Page />);

    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Saved" }));
    expect(screen.queryByTestId("form-status")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("form-status")).toBeNull();
  });
});
