import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import MarkdownBlockEditor, { EditedMarkdownPart } from "./MarkdownBlockEditor";

const STORED = '<div class="sign-off">Signed.</div>';

describe("MarkdownBlockEditor", () => {
  it("opens the exact Markdown in a text box, under its warning, with focus in it", () => {
    renderWithMantine(
      <MarkdownBlockEditor value={STORED} onDone={vi.fn()} onCancel={vi.fn()} />,
    );

    const box = screen.getByRole("textbox", { name: "Markdown for this part" });

    expect(box).toHaveValue(STORED);
    expect(box).toHaveFocus();
    expect(
      screen.getByText(
        "You are editing the Markdown this part is stored as. Turva checks it when you save, but cannot show it formatted until then.",
      ),
    ).toBeInTheDocument();
  });

  it("hands back exactly what was typed on Done", async () => {
    const onDone = vi.fn();

    renderWithMantine(
      <MarkdownBlockEditor value={STORED} onDone={onDone} onCancel={vi.fn()} />,
    );

    const box = screen.getByRole("textbox", { name: "Markdown for this part" });

    await userEvent.clear(box);
    await userEvent.type(box, "Line one.  {Enter}Line two.");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));

    expect(onDone).toHaveBeenCalledWith("Line one.  \nLine two.");
  });

  it("hands back nothing typed on Cancel", async () => {
    const onDone = vi.fn();
    const onCancel = vi.fn();

    renderWithMantine(
      <MarkdownBlockEditor value={STORED} onDone={onDone} onCancel={onCancel} />,
    );

    await userEvent.type(screen.getByRole("textbox", { name: "Markdown for this part" }), "x");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("MarkdownBlockEditor, read-only", () => {
  it("shows the Markdown frozen, and offers neither Done nor Cancel", () => {
    renderWithMantine(
      <MarkdownBlockEditor value={STORED} onDone={vi.fn()} onCancel={vi.fn()} readOnly />,
    );

    expect(screen.getByRole("textbox", { name: "Markdown for this part" })).toHaveAttribute(
      "readonly",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("EditedMarkdownPart", () => {
  function renderEdited(readOnly = false) {
    const handlers = { onCheckedChange: vi.fn(), onEditAgain: vi.fn(), onPutBack: vi.fn() };

    renderWithMantine(
      <EditedMarkdownPart
        original={STORED}
        markdown="<div>Changed.</div>"
        checked={false}
        error="Tick this box once you have checked this part."
        readOnly={readOnly}
        {...handlers}
      />,
    );

    return handlers;
  }

  it("shows the original drawn, the new Markdown as written, and the tick box", async () => {
    const { onCheckedChange, onEditAgain } = renderEdited();

    expect(screen.getByRole("group", { name: "Original text" })).toHaveTextContent("Signed.");
    expect(screen.getByRole("textbox", { name: "The Markdown you wrote" })).toHaveValue(
      "<div>Changed.</div>",
    );
    expect(
      screen.getByText("Tick this box once you have checked this part."),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("checkbox", { name: "I have checked this part" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit Markdown again" }));

    expect(onCheckedChange).toHaveBeenCalledWith(true);
    expect(onEditAgain).toHaveBeenCalledTimes(1);
  });

  it("cannot be typed into: the new Markdown is shown, not edited, here", () => {
    renderEdited();

    expect(screen.getByRole("textbox", { name: "The Markdown you wrote" })).toHaveAttribute(
      "readonly",
    );
  });

  it("offers nothing once read-only", () => {
    renderEdited(true);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("checkbox", { name: "I have checked this part" })).toBeDisabled();
  });
});
