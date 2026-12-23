/**
 * NoticeModal Component Tests
 *
 * The pop-up is named by its heading, says how things stand as a status
 * line rather than a card, opens on its heading, and closes on its button
 * or Escape.
 */

import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithMantine } from "@/test/test-utils";
import NoticeModal from "./NoticeModal";

function renderNotice(onClose = vi.fn(), opened = true) {
  renderWithMantine(
    <NoticeModal
      opened={opened}
      onClose={onClose}
      title="MIT-001: Fictional daily check"
      variant="info"
      status="You no longer have access"
      description="This mitigation is no longer yours to open."
    />,
  );

  return onClose;
}

describe("NoticeModal", () => {
  it("is a dialog named by its heading, saying how things stand in a line", async () => {
    renderNotice();

    const dialog = await screen.findByRole("dialog", {
      name: "MIT-001: Fictional daily check",
    });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "MIT-001: Fictional daily check",
    );
    expect(screen.getByTestId("status-line")).toHaveTextContent("You no longer have access");
    expect(screen.getByText("This mitigation is no longer yours to open.")).toBeInTheDocument();
  });

  it("opens on its heading, not on the button", async () => {
    renderNotice();

    await screen.findByRole("dialog");

    expect(screen.getByRole("button", { name: "Close" })).not.toHaveFocus();
  });

  it("closes on its button", async () => {
    const onClose = renderNotice();

    await userEvent.click(await screen.findByRole("button", { name: "Close" }));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on Escape", async () => {
    const onClose = renderNotice();
    await screen.findByRole("dialog");

    await userEvent.keyboard("{Escape}");

    expect(onClose).toHaveBeenCalled();
  });

  it("shows nothing while closed", () => {
    renderNotice(vi.fn(), false);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
