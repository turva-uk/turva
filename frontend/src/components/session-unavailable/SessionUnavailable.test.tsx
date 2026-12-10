import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import SessionUnavailable from "./SessionUnavailable";

describe("SessionUnavailable", () => {
  it("announces the failed check without claiming sign-out", () => {
    renderWithMantine(<SessionUnavailable retrying={false} onRetry={() => {}} />);
    expect(screen.getByRole("status")).toHaveTextContent("Turva is unavailable");
    expect(screen.getByRole("status")).toHaveTextContent("We could not check your session");
    expect(screen.queryByText(/signed out/i)).not.toBeInTheDocument();
  });

  it("offers a keyboard-operable retry", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    renderWithMantine(<SessionUnavailable retrying={false} onRetry={retry} />);
    await user.tab();
    expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("keeps the pending action visible but blocks repeat activation", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    renderWithMantine(<SessionUnavailable retrying onRetry={retry} />);
    const button = screen.getByRole("button", { name: "Trying again…" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await user.click(button);
    await user.keyboard("{Enter}");
    expect(retry).not.toHaveBeenCalled();
  });
});
