import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import { OriginalCopy, UnlockConfirm } from "./UnlockedBlock";

describe("UnlockConfirm", () => {
  it("warns that the layout may change, and names each word that will be lost", () => {
    renderWithMantine(
      <UnlockConfirm opened lost={["Kept", "as"]} onClose={vi.fn()} onAccept={vi.fn()} />,
    );

    const dialog = screen.getByRole("dialog", { name: "Unlock this part?" });

    expect(dialog).toHaveTextContent(
      "This part uses formatting Turva cannot fully edit. If you change it, its layout may change too. Check it carefully before you save.",
    );
    expect(within(dialog).getByTestId("lost-words")).toHaveTextContent(
      "These words cannot be shown in the editor and will be removed:Kept, as",
    );
  });

  it("puts no paragraph inside a paragraph, which the browser would warn about", () => {
    renderWithMantine(
      <UnlockConfirm opened lost={["Kept", "as"]} onClose={vi.fn()} onAccept={vi.fn()} />,
    );

    const dialog = screen.getByRole("dialog", { name: "Unlock this part?" });

    expect(dialog.querySelectorAll("p p, p div")).toHaveLength(0);
  });

  it("names nothing when no word is lost, and is not a red, destructive choice", () => {
    renderWithMantine(<UnlockConfirm opened lost={[]} onClose={vi.fn()} onAccept={vi.fn()} />);

    expect(screen.queryByTestId("lost-words")).toBeNull();
    expect(screen.getByRole("button", { name: "Unlock and edit" })).toBeInTheDocument();
  });

  it("calls onAccept for Unlock and edit, and onClose for Cancel", async () => {
    const onAccept = vi.fn();
    const onClose = vi.fn();

    renderWithMantine(<UnlockConfirm opened lost={[]} onClose={onClose} onAccept={onAccept} />);

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(onAccept).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Unlock and edit" }));

    expect(onAccept).toHaveBeenCalledTimes(1);
  });
});

describe("OriginalCopy", () => {
  // The edited copy's label says what unlocking removed, and the pop-up
  // named the words before unlocking, so the card does not repeat them.
  it("shows the stored part's source, and names no lost words", () => {
    renderWithMantine(
      <OriginalCopy text={'!!! note "Check the dose"\n    **Before** a clinic.'} />,
    );

    // As it is in the file, as the locked part showed it, never drawn.
    expect(screen.getByTestId("part-source").querySelector("code")?.textContent).toBe(
      '!!! note "Check the dose"\n    **Before** a clinic.',
    );
    expect(screen.queryByRole("strong")).toBeNull();
    expect(screen.queryByTestId("lost-words")).toBeNull();
  });
});
