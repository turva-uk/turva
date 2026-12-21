import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import ProtectedPart from "./ProtectedPart";
import { structureOf } from "./structure";
import { statusColours } from "@/styles/semanticColours";

const HTML = "<div>Kept as it is.</div>";

function renderPart(props: { readOnly?: boolean; withDelete?: boolean } = {}) {
  const onUnlock = vi.fn();
  const onDelete = vi.fn();

  renderWithMantine(
    <ProtectedPart
      text={HTML}
      reading={structureOf(HTML)}
      readOnly={props.readOnly}
      onUnlock={onUnlock}
      onDelete={props.withDelete === false ? undefined : onDelete}
    />,
  );

  return { onUnlock, onDelete };
}

describe("ProtectedPart", () => {
  it("shows Turva's note above the part, and the part in a box of its own", () => {
    renderPart();

    const part = screen.getByTestId("protected-part");
    const text = within(part).getByTestId("locked-text");

    expect(part).toHaveTextContent("This part is locked");
    expect(part).toHaveTextContent("You can leave the text as it is.");
    expect(text).toHaveTextContent(/Kept as it is\./);
    // Turva's words never run into the document's.
    expect(text).not.toHaveTextContent("This part is locked");
  });

  // Drawn as FieldClash is, since both show something to deal with and how.
  it("holds the note and the part in one card, with FieldClash's info stripe", () => {
    renderPart();

    const part = screen.getByTestId("protected-part");
    const card = within(part).getByTestId("locked-text").closest(".mantine-Card-root");

    expect(card).not.toBeNull();
    expect(card).toHaveTextContent("This part is locked");
    expect(card).toHaveAttribute("data-stripe", "info");
    expect(card?.getAttribute("style")).toContain(
      `--base-card-stripe: ${statusColours.info.fg}`,
    );
    expect(within(part).queryByTestId("guidance-note")).toBeNull();
  });

  // Leaving the part as it is is a choice too, so the buttons come last,
  // on the right, after "Optional", never between the note and the part.
  it("puts the buttons after the part, on the right, after the word Optional", () => {
    renderPart();

    const text = screen.getByTestId("locked-text");
    const actions = screen.getByTestId("locked-part-actions");
    const buttons = within(actions).getAllByRole("button");

    expect(
      text.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(actions.getAttribute("style")).toContain("--group-justify: flex-end");
    expect(actions.firstElementChild).toHaveTextContent(/^Optional$/);
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Unlock to edit",
      "Delete this part",
    ]);
  });

  it("unlocks only after the pop-up is accepted", async () => {
    const { onUnlock } = renderPart();

    await userEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));

    expect(onUnlock).not.toHaveBeenCalled();

    const dialog = await screen.findByRole("dialog", { name: "Unlock this part?" });

    await userEvent.click(within(dialog).getByRole("button", { name: "Unlock and edit" }));

    expect(onUnlock).toHaveBeenCalledTimes(1);
  });

  it("stays locked when the pop-up is cancelled", async () => {
    const { onUnlock } = renderPart();

    await userEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));
    await userEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }),
    );

    expect(onUnlock).not.toHaveBeenCalled();
    expect(screen.getByText("This part is locked")).toBeInTheDocument();
  });

  it("deletes the part only once the person confirms it", async () => {
    const { onDelete } = renderPart();

    await userEvent.click(screen.getByRole("button", { name: "Delete this part" }));

    const dialog = await screen.findByRole("dialog", { name: "Delete this part?" });

    expect(dialog).toHaveTextContent("cannot be brought back with undo");
    expect(onDelete).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Delete this part" }));

    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("offers no delete for a part that cannot be deleted, such as a whole narrative", () => {
    renderPart({ withDelete: false });

    expect(screen.getByRole("button", { name: "Unlock to edit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete this part" })).toBeNull();
  });

  it("offers nothing, and does not say it can be unlocked, when read-only", () => {
    renderPart({ readOnly: true });

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByTestId("protected-part")).not.toHaveTextContent("unlock");
  });

  it("offers no way to edit its Markdown: only unlocking and deleting", () => {
    renderPart();

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Unlock to edit",
      "Delete this part",
    ]);
    expect(screen.queryByText(/Markdown/)).toBeNull();
  });
});
