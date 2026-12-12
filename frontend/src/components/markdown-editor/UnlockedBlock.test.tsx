import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import { focusUncheckedNarrative } from "./lockedParts";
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
  it("draws the stored part, and names the words the editor's copy lost", () => {
    renderWithMantine(<OriginalCopy text="**Reviewed** in March." lost={["Signed"]} />);

    expect(screen.getByText("Reviewed").tagName).toBe("STRONG");
    expect(screen.getByTestId("lost-words")).toHaveTextContent("Signed");
  });
});

describe("focusUncheckedNarrative", () => {
  it("moves to the tick box of the unlocked narrative inside the container", () => {
    const { container } = renderWithMantine(
      <div>
        <input type="checkbox" aria-label="Elsewhere" />
        <div data-unlocked-narrative="">
          <input type="checkbox" aria-label="I have checked this part" />
        </div>
      </div>,
    );

    focusUncheckedNarrative(container);

    expect(screen.getByRole("checkbox", { name: "I have checked this part" })).toHaveFocus();
  });
});
