/**
 * NarrativeField: a narrative edited part by part, or shown read-only
 * with the reason when Turva cannot open it for editing.
 */

import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SAMPLE_HTML_PART } from "@/components/markdown-editor/sampleDocument";
import { lockedPart } from "@/test/narrativeParts";
import { SAMPLE_NARRATIVE } from "@/test/safetyFile";
import { renderWithMantine } from "@/test/test-utils";

import NarrativeField from "./NarrativeField";

describe("NarrativeField", () => {
  it("opens the parts Turva sent in the editor, locking only the part it cannot show", async () => {
    const onDraftChange = vi.fn();
    renderWithMantine(
      <NarrativeField parts={SAMPLE_NARRATIVE} stored="" onDraftChange={onDraftChange} />,
    );

    const editor = await screen.findByRole("textbox", { name: "Additional narrative" });
    expect(
      within(editor).getByRole("heading", { name: "6. Conclusion and sign-off" }),
    ).toBeInTheDocument();
    expect(await lockedPart(SAMPLE_HTML_PART)).toHaveTextContent("This part is locked");
    // The form hears of the draft as soon as the editor opens, unchanged.
    await waitFor(() => expect(onDraftChange).toHaveBeenCalled());
    expect(onDraftChange.mock.lastCall?.[0]).toMatchObject({ changed: false });
  });

  it("opens an empty editor for a new record", async () => {
    renderWithMantine(
      <NarrativeField
        parts={{ blocks: [], unavailable: null }}
        stored=""
        onDraftChange={vi.fn()}
      />,
    );

    expect(
      await screen.findByRole("textbox", { name: "Additional narrative" }),
    ).toHaveAttribute("contenteditable", "true");
  });

  it("gives the narrative the taller writing area, which a document's editor does not take", async () => {
    renderWithMantine(
      <NarrativeField
        parts={{ blocks: [], unavailable: null }}
        stored=""
        onDraftChange={vi.fn()}
      />,
    );

    await screen.findByRole("textbox", { name: "Additional narrative" });

    expect(screen.getByTestId("editor-writing-area")).toHaveAttribute("data-tall", "true");
  });

  it("shows a narrative Turva cannot open read-only, with the reason, and no editor", () => {
    renderWithMantine(
      <NarrativeField
        parts={{ blocks: null, unavailable: "This narrative is too large to edit here." }}
        stored={"## Notes\n\nA **fictional** stored narrative."}
        onDraftChange={vi.fn()}
      />,
    );

    const shown = screen.getByTestId("narrative-unavailable");
    expect(shown).toHaveTextContent("Additional narrative");
    expect(shown).toHaveTextContent("This narrative is too large to edit here.");
    // Locked whole, so its raw text, never drawn.
    expect(within(shown).getByTestId("part-source").querySelector("code")?.textContent).toBe(
      "## Notes\n\nA **fictional** stored narrative.",
    );
    expect(within(shown).queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Additional narrative" })).toBeNull();
  });

  it("says there is no narrative when the one it cannot open is empty", () => {
    renderWithMantine(
      <NarrativeField
        parts={{ blocks: null, unavailable: "Turva cannot read this file's settings." }}
        stored=""
        onDraftChange={vi.fn()}
      />,
    );

    expect(screen.getByText("There is no narrative.")).toBeInTheDocument();
  });

  it("shows the server's message under the narrative", () => {
    renderWithMantine(
      <NarrativeField
        parts={SAMPLE_NARRATIVE}
        stored=""
        onDraftChange={vi.fn()}
        error="Shorten the narrative."
      />,
    );

    expect(screen.getByText("Shorten the narrative.")).toBeInTheDocument();
  });

  it("offers no unlocking when read-only", async () => {
    renderWithMantine(
      <NarrativeField parts={SAMPLE_NARRATIVE} stored="" onDraftChange={vi.fn()} readOnly />,
    );

    await lockedPart(SAMPLE_HTML_PART);
    expect(screen.queryByRole("button", { name: "Unlock to edit" })).toBeNull();
  });
});
