import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithMantine } from "@/test/test-utils";
import UserStoryNavigation, { NAVIGATION_NOTE } from "./UserStoryNavigation";

describe("UserStoryNavigation", () => {
  it("is a navigation landmark named for the story", () => {
    renderWithMantine(<UserStoryNavigation />);

    expect(screen.getByRole("navigation", { name: "User story" })).toBeInTheDocument();
  });

  it("says it is not part of the app", () => {
    renderWithMantine(<UserStoryNavigation />);

    expect(screen.getByText(NAVIGATION_NOTE)).toBeInTheDocument();
  });

  it("has no way back on the first step", () => {
    renderWithMantine(<UserStoryNavigation onForward={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Previous step" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next step" })).toBeEnabled();
  });

  it("has no way on from the last step", () => {
    renderWithMantine(<UserStoryNavigation onBack={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Previous step" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next step" })).toBeDisabled();
  });

  it("moves back and forward when asked", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const onForward = vi.fn();

    renderWithMantine(<UserStoryNavigation onBack={onBack} onForward={onForward} />);

    await user.click(screen.getByRole("button", { name: "Previous step" }));
    await user.click(screen.getByRole("button", { name: "Next step" }));

    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onForward).toHaveBeenCalledTimes(1);
  });
});
