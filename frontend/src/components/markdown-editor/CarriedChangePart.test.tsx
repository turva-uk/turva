import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import CarriedChangePart, { type CarriedChangePartProps } from "./CarriedChangePart";

function draw(props: Partial<CarriedChangePartProps> = {}) {
  const actions = {
    onKeep: vi.fn(),
    onDrop: vi.fn(),
    onEdit: vi.fn(),
    onChangeDecision: vi.fn(),
  };

  renderWithMantine(
    <CarriedChangePart
      decision="undecided"
      texts={["My fictional paragraph."]}
      replaced={["The fictional paragraph I changed."]}
      canEdit
      {...actions}
      {...props}
    />,
  );

  return actions;
}

describe("CarriedChangePart", () => {
  it("offers Keep, Drop and Edit while undecided, each for this part alone", async () => {
    const user = userEvent.setup();
    const actions = draw();

    expect(screen.getByText("Your change, carried over")).toBeInTheDocument();
    expect(screen.getByText("My fictional paragraph.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep" }));
    await user.click(screen.getByRole("button", { name: "Drop" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(actions.onKeep).toHaveBeenCalledOnce();
    expect(actions.onDrop).toHaveBeenCalledOnce();
    expect(actions.onEdit).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: /all/i })).not.toBeInTheDocument();
  });

  it("offers no Edit when the editor cannot show the change formatted", () => {
    draw({ canEdit: false });

    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("says what was decided, with Change decision to undo it", async () => {
    const user = userEvent.setup();
    const actions = draw({ decision: "kept" });

    expect(screen.getByText("Your change, carried over: kept")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Keep" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change decision" }));
    expect(actions.onChangeDecision).toHaveBeenCalledOnce();
  });

  it("shows the newer version's text once dropped", () => {
    draw({ decision: "dropped" });

    expect(screen.getByText("The fictional paragraph I changed.")).toBeInTheDocument();
    expect(screen.queryByText("My fictional paragraph.")).not.toBeInTheDocument();
  });

  it("shows the text it replaces above the editor's copy while edited", () => {
    draw({ decision: "edited", children: "The editor's copy" });

    expect(screen.getByText("Original text")).toBeInTheDocument();
    expect(screen.getByText("The fictional paragraph I changed.")).toBeInTheDocument();
    expect(screen.getByText("The editor's copy")).toBeInTheDocument();
  });

  it("shows what a deletion deleted", () => {
    draw({ texts: [], canEdit: false });

    expect(screen.getByText("You deleted this part.")).toBeInTheDocument();
    expect(screen.getByText("The fictional paragraph I changed.")).toBeInTheDocument();
  });

  it("offers nothing when read-only", () => {
    draw({ readOnly: true });

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps what to do and the buttons in the strip, apart from the person's text", () => {
    draw();

    const strip = document.querySelector("[data-change-strip]");

    expect(strip).toHaveTextContent(
      "Keep your change, drop it to keep the newer version's text, or edit it.",
    );
    expect(strip).toContainElement(screen.getByRole("button", { name: "Keep" }));
    expect(strip).not.toHaveTextContent("My fictional paragraph.");
  });
});
