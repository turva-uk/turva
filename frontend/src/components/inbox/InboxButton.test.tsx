import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { renderWithMantine } from "@/test/test-utils";
import InboxButton, { WAITING_COLOUR } from "./InboxButton";

describe("InboxButton", () => {
  it.each(["hover", "focus"] as const)("explains the envelope on %s", async (interaction) => {
    const user = userEvent.setup();
    renderWithMantine(<InboxButton label="Inbox" onClick={() => undefined} />);
    if (interaction === "hover")
      await user.hover(screen.getByRole("button", { name: "Inbox" }));
    else await user.tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Open inbox");
  });

  it("opens the inbox when pressed", async () => {
    const onClick = vi.fn();
    renderWithMantine(<InboxButton label="Inbox" onClick={onClick} />);

    await userEvent.setup().click(screen.getByRole("button", { name: "Inbox" }));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it("shows no number while nothing is waiting", () => {
    renderWithMantine(<InboxButton label="Inbox" onClick={() => undefined} />);

    expect(screen.queryByTestId("inbox-count")).not.toBeInTheDocument();
  });

  it("shows how many are waiting, and says so to a screen reader", () => {
    renderWithMantine(<InboxButton label="Inbox" count={3} onClick={() => undefined} />);

    expect(screen.getByTestId("inbox-count")).toHaveTextContent("3");
    expect(screen.getByRole("button", { name: "Inbox (3 waiting)" })).toBeInTheDocument();
  });

  it("turns the envelope yellow while anything is waiting, and white otherwise", () => {
    const { rerender } = renderWithMantine(
      <InboxButton label="Inbox" count={1} onClick={() => undefined} />,
    );
    const envelope = () => screen.getByRole("button").querySelector("svg");

    expect(envelope()).toHaveAttribute("stroke", WAITING_COLOUR);

    rerender(<InboxButton label="Inbox" count={0} onClick={() => undefined} />);

    expect(envelope()).toHaveAttribute("stroke", "var(--mantine-color-white)");
  });

  it("shows ten or more as 9+", () => {
    renderWithMantine(<InboxButton label="Inbox" count={12} onClick={() => undefined} />);

    expect(screen.getByTestId("inbox-count")).toHaveTextContent("9+");
  });
});
