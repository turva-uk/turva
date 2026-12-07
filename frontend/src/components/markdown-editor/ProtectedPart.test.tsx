import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import ProtectedPart, { EDIT_MARKDOWN } from "./ProtectedPart";
import { structureOf } from "./structure";

const HTML = "<div>Kept as it is.</div>";

function renderPart(
  props: { readOnly?: boolean; withDelete?: boolean; withMarkdown?: boolean } = {},
) {
  const onUnlock = vi.fn();
  const onDelete = vi.fn();
  const onEditMarkdown = vi.fn();

  renderWithMantine(
    <ProtectedPart
      text={HTML}
      reading={structureOf(HTML)}
      readOnly={props.readOnly}
      onUnlock={onUnlock}
      onDelete={props.withDelete === false ? undefined : onDelete}
      onEditMarkdown={props.withMarkdown ? onEditMarkdown : undefined}
    />,
  );

  return { onUnlock, onDelete, onEditMarkdown };
}

describe("ProtectedPart", () => {
  it("shows Turva's note above the part, drawn as a reader shows it", () => {
    renderPart();

    const part = screen.getByTestId("protected-part");
    const note = within(part).getByTestId("guidance-note");

    expect(note).toHaveTextContent("This part is locked");
    expect(note).toHaveTextContent("You can unlock it to edit it.");
    expect(part).toHaveTextContent(/Kept as it is\./);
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
    expect(screen.getByTestId("guidance-note")).not.toHaveTextContent("unlock");
  });

  it("offers Edit Markdown only in its More menu, worded for technical people", async () => {
    const { onEditMarkdown, onUnlock } = renderPart({ withMarkdown: true });

    expect(screen.queryByText(EDIT_MARKDOWN)).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "More for this locked part" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: EDIT_MARKDOWN }));

    expect(EDIT_MARKDOWN).toBe("Edit Markdown (for people who know Markdown)");
    expect(onEditMarkdown).toHaveBeenCalledTimes(1);
    expect(onUnlock).not.toHaveBeenCalled();
  });

  it("has no More menu without a handler", () => {
    renderPart();
    expect(screen.queryByRole("button", { name: "More for this locked part" })).toBeNull();
  });

  it("has no More menu when read-only, even with a handler", () => {
    renderPart({ withMarkdown: true, readOnly: true });
    expect(screen.queryByRole("button", { name: "More for this locked part" })).toBeNull();
  });
});
