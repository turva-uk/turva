/**
 * MitigationForm Component Tests
 */

import { describe, expect, it, vi } from "vitest";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { blankMitigation } from "@/lib/safety";
import { renderWithMantine } from "@/test/test-utils";
import {
  FLAGGING_MITIGATION,
  SAMPLE_HAZARDS,
  SAMPLE_MITIGATION_OPTIONS,
  SAMPLE_RESPONSIBLE,
} from "@/test/safetyFile";

import {
  SAMPLE_HTML_PART,
  SAMPLE_PLAIN_PART,
} from "@/components/markdown-editor/sampleDocument";
import {
  deletePart,
  keptOrWritten,
  lockedPart,
  SAMPLE_NARRATIVE,
  theEditor,
  unlockPart,
} from "@/test/narrativeParts";
import MitigationForm from "./MitigationForm";

function renderForm(props: Partial<Parameters<typeof MitigationForm>[0]> = {}) {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  const { unmount } = renderWithMantine(
    <MitigationForm
      hazards={SAMPLE_HAZARDS}
      options={SAMPLE_MITIGATION_OPTIONS}
      responsible={SAMPLE_RESPONSIBLE}
      onSubmit={onSubmit}
      onCancel={onCancel}
      {...props}
    />,
  );

  return { onSubmit, onCancel, unmount };
}

async function choose(name: string, option: string) {
  await userEvent.click(screen.getByRole("combobox", { name }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

describe("MitigationForm", () => {
  it("assumes no control type, and saves only once the required fields are given", async () => {
    const onProblems = vi.fn();
    const { onSubmit } = renderForm({
      initial: blankMitigation("cso@example.test"),
      onProblems,
    });

    expect(screen.getByRole("combobox", { name: "Control type" })).toHaveValue("");
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));
    expect(onSubmit).not.toHaveBeenCalled();
    // The title and the control type: each error beside its field, and the
    // count for the page. No list of problems at the bottom.
    expect(onProblems).toHaveBeenCalledExactlyOnceWith(2, false);
    expect(
      screen.getByRole("textbox", { name: "Mitigation title" }),
    ).toHaveAccessibleDescription(/Give the mitigation a title\./);
    expect(screen.getByText("Choose a control type.")).toBeVisible();
    expect(screen.queryByRole("alert", { name: "Mitigation validation problems" })).toBeNull();

    await userEvent.type(
      screen.getByRole("textbox", { name: "Mitigation title" }),
      "Fictional control",
    );
    await choose("Control type", "Technical");
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      title: "Fictional control",
      status: "proposed",
      owner: "cso@example.test",
      control_type: "technical",
      hazards: [],
      evidence: "",
    });
  });

  it.each([
    ["the form", FLAGGING_MITIGATION, "Mitigation status", "Control type"],
    [
      "a read-only record",
      { ...FLAGGING_MITIGATION, status: "under review" },
      "Recorded status",
      "Recorded control type",
    ],
  ])(
    "puts the fields of %s in MitigationDetail's order",
    async (_name, initial, status, type) => {
      renderForm({ initial });
      await screen.findByRole("textbox", { name: "Additional narrative" });

      const fields = [
        "Mitigation title",
        status,
        "Responsible person",
        type,
        "Implementation and verification evidence",
        "Linked hazards",
        "Additional narrative",
      ].map(
        (name) =>
          screen.queryByRole("textbox", { name }) ?? screen.getByRole("combobox", { name }),
      );
      const onScreen = [...fields].sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
      );

      expect(onScreen).toEqual(fields);
    },
  );

  it.each([
    ["the form", FLAGGING_MITIGATION, "Control type"],
    [
      "a read-only record",
      { ...FLAGGING_MITIGATION, status: "under review" },
      "Recorded control type",
    ],
  ])(
    "shows the version opened between the control type and the evidence in %s",
    (_name, initial, type) => {
      const reference = "c".repeat(40);
      renderForm({ initial, version: "3", reference });

      const label = screen.getByText("Version:");
      const control =
        screen.queryByRole("textbox", { name: type }) ??
        screen.getByRole("combobox", { name: type });
      const evidence = screen.getByRole("textbox", {
        name: "Implementation and verification evidence",
      });
      expect(control.compareDocumentPosition(label)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(label.compareDocumentPosition(evidence)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

      const line = label.closest(".mantine-Group-root");
      expect(line).toHaveTextContent(/^Version:\s*3, reference c{8}$/);
      expect(line?.querySelector("code")).toBeNull();
      expect(screen.getByText("cccccccc")).toHaveAttribute(
        "title",
        `Saved version ${reference}`,
      );
    },
  );

  it("shows only the safety file's reference for a new mitigation, and nothing without one", () => {
    const { unmount } = renderForm({ reference: "c".repeat(40) });
    expect(screen.queryByText("Version:")).not.toBeInTheDocument();
    expect(
      screen.getByText("Safety file reference:").closest(".mantine-Group-root"),
    ).toHaveTextContent(/^Safety file reference:\s*c{8}$/);
    unmount();

    renderForm();
    expect(screen.queryByText("Safety file reference:")).not.toBeInTheDocument();
  });

  it("says status does not change risk in a guidance note just above the status field", () => {
    renderForm({ initial: FLAGGING_MITIGATION });

    const note = screen.getByTestId("guidance-note");
    expect(note).toHaveTextContent("Mitigation status does not change risk");
    expect(note.nextElementSibling).toContainElement(
      screen.getByRole("combobox", { name: "Mitigation status" }),
    );
  });

  it("hands back only the write fields: no version, no record fields and no risk level", async () => {
    const { onSubmit } = renderForm({ initial: FLAGGING_MITIGATION });

    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(onSubmit.mock.calls[0])).not.toMatch(
      /expected_head|risk_level|risk_label|"id"|created|updated/,
    );
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      control_type: FLAGGING_MITIGATION.control_type,
      hazards: FLAGGING_MITIGATION.hazards,
    });
  });

  it("requires evidence once a control is implemented or verified", async () => {
    const { onSubmit } = renderForm({ initial: { ...FLAGGING_MITIGATION, evidence: "" } });

    expect(
      screen.getByRole("textbox", { name: "Implementation and verification evidence" }),
    ).toBeRequired();
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(
      screen.getAllByText(
        "A mitigation marked implemented needs implementation and verification evidence.",
      ).length,
    ).toBeGreaterThan(0);

    await choose("Mitigation status", "Proposed");
    expect(
      screen.getByRole("textbox", { name: "Implementation and verification evidence" }),
    ).not.toBeRequired();
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("names the hazards a new mitigation starts linked to", async () => {
    const { onSubmit } = renderForm({
      initial: { ...blankMitigation("cso@example.test", ["HAZ-002"]), title: "Fictional" },
    });

    await choose("Control type", "Procedural");
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ hazards: ["HAZ-002"] });
  });

  it("keeps a link to a hazard not in the list rather than dropping it", async () => {
    const { onSubmit } = renderForm({
      initial: { ...FLAGGING_MITIGATION, hazards: ["HAZ-001", "HAZ-099"] },
    });

    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ hazards: ["HAZ-001", "HAZ-099"] });
  });

  it("says a mitigation's status never changes risk", () => {
    renderForm();

    expect(screen.getByText("Mitigation status does not change risk")).toBeInTheDocument();
  });

  it("shows the server's message under the field it names", () => {
    renderForm({
      initial: FLAGGING_MITIGATION,
      fieldErrors: { owner: "Choose someone on this file's clinical safety team." },
    });

    const owner = screen.getByRole("combobox", { name: "Responsible person" });
    expect(owner).toHaveAccessibleDescription(
      /Choose someone on this file's clinical safety team\./,
    );
  });

  it("opens the narrative's parts in the editor, and leaves it out of a save that does not change it", async () => {
    const { onSubmit } = renderForm({
      initial: FLAGGING_MITIGATION,
      narrative: SAMPLE_NARRATIVE,
    });

    const editor = await screen.findByRole("textbox", { name: "Additional narrative" });
    expect(
      within(editor).getByRole("heading", { name: "6. Conclusion and sign-off" }),
    ).toBeInTheDocument();
    expect(within(editor).getByText("acceptable").tagName).toBe("STRONG");
    // A part the editor cannot show faithfully is locked on its own.
    expect(await lockedPart(SAMPLE_HTML_PART)).toHaveTextContent("This part is locked");

    await userEvent.type(screen.getByRole("textbox", { name: "Mitigation title" }), " edited");
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    // Nothing changed, so the server keeps it exactly as stored.
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty("narrative");
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty("body");
  });

  it("sends the narrative as its parts once it changes: kept parts by id, never as text", async () => {
    const { onSubmit } = renderForm({
      initial: FLAGGING_MITIGATION,
      narrative: SAMPLE_NARRATIVE,
    });

    await deletePart(SAMPLE_HTML_PART);
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(keptOrWritten(onSubmit.mock.calls[0]![0].narrative)).toEqual([0, 1, 2, 4]);
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty("body");
  });

  it("saves an unlocked part only once it is ticked as checked", async () => {
    const onProblems = vi.fn();
    const { onSubmit } = renderForm({
      initial: FLAGGING_MITIGATION,
      narrative: SAMPLE_NARRATIVE,
      onProblems,
    });

    await unlockPart(SAMPLE_PLAIN_PART);
    const box = await screen.findByRole("checkbox", { name: "I have checked this part" });

    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onProblems).toHaveBeenCalledExactlyOnceWith(1, false);
    expect(box).not.toHaveFocus();
    expect(await screen.findByText(/Tick this box/)).toBeInTheDocument();

    await userEvent.click(box);
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const entries = onSubmit.mock.calls[0]![0].narrative;
    expect(keptOrWritten(entries)).toEqual([0, 1, 2, 3, "written"]);
    expect(entries.at(-1)).toMatchObject({
      text: "Reviewed at the fictional safety board in March.",
    });
  });

  it("counts an unticked part and a missing field together", async () => {
    const onProblems = vi.fn();
    const { onSubmit } = renderForm({
      initial: { ...FLAGGING_MITIGATION, title: "" },
      narrative: SAMPLE_NARRATIVE,
      onProblems,
    });

    await unlockPart(SAMPLE_PLAIN_PART);
    await screen.findByRole("checkbox", { name: "I have checked this part" });
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onProblems).toHaveBeenCalledExactlyOnceWith(2, false);
    expect(await screen.findByText(/Tick this box/)).toBeInTheDocument();
    expect(screen.getByText("Give the mitigation a title.")).toBeVisible();
  });

  it("hands a narrative save Turva cannot prove to the page, and sends nothing", async () => {
    const onNarrativeRefused = vi.fn();
    const onProblems = vi.fn();
    const { onSubmit } = renderForm({
      initial: FLAGGING_MITIGATION,
      narrative: SAMPLE_NARRATIVE,
      onNarrativeRefused,
      onProblems,
    });

    await deletePart(SAMPLE_HTML_PART);
    // A line typed with spaces in front: the file's readers would show it
    // differently, so the browser refuses the save.
    act(() => {
      theEditor().commands.insertContentAt(0, {
        type: "paragraph",
        content: [{ type: "text", text: "  Indented by hand." }],
      });
    });
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onNarrativeRefused).toHaveBeenCalledTimes(1);
    // Nothing else needs attention, so the refusal is the only message.
    expect(onProblems).not.toHaveBeenCalled();
    expect(onNarrativeRefused.mock.calls[0]![0]).toMatchObject({ kind: "not-saved" });
    expect(onNarrativeRefused.mock.calls[0]![0].detail).toContain(
      "starts with spaces or a tab",
    );
  });

  it("shows a narrative Turva cannot open read-only, with why, and still saves the other fields", async () => {
    const { onSubmit } = renderForm({
      initial: { ...FLAGGING_MITIGATION, body: "A fictional stored narrative." },
      narrative: { blocks: null, unavailable: "This narrative is too large to edit here." },
    });

    expect(screen.getByText("This narrative is too large to edit here.")).toBeInTheDocument();
    expect(screen.getByText("A fictional stored narrative.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Additional narrative" })).toBeNull();

    await userEvent.type(screen.getByRole("textbox", { name: "Mitigation title" }), " edited");
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty("narrative");
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty("body");
  });

  it("shows the server's message for the narrative", () => {
    renderForm({
      initial: FLAGGING_MITIGATION,
      fieldErrors: { narrative: "Shorten the narrative." },
    });

    expect(screen.getByText("Shorten the narrative.")).toBeInTheDocument();
  });

  it("opens a record with a status Turva does not know read only, keeping it", () => {
    const { onSubmit } = renderForm({
      initial: { ...FLAGGING_MITIGATION, status: "under review" },
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Read-only mitigation");
    expect(screen.getByRole("textbox", { name: "Recorded status" })).toHaveValue(
      "under review",
    );
    expect(screen.queryByRole("button", { name: "Save mitigation" })).not.toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps the draft and saves nothing once editing is revoked", async () => {
    const { onSubmit } = renderForm({ initial: FLAGGING_MITIGATION, readOnly: true });

    const title = screen.getByRole("textbox", { name: "Mitigation title" });
    await userEvent.type(title, " unwanted");
    expect(title).toHaveValue(FLAGGING_MITIGATION.title);
    await userEvent.click(screen.getByRole("button", { name: "Save mitigation" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not save twice while a save is under way", async () => {
    const { onSubmit } = renderForm({ initial: FLAGGING_MITIGATION, saving: true });

    const form = screen.getByRole("button", { name: "Save mitigation" }).closest("form");
    if (!form) throw new Error("No form");
    form.requestSubmit();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(within(form).getByRole("button", { name: "Cancel" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});

describe("telling the page when the draft changes", () => {
  it("says nothing as the form opens", () => {
    const onDraftChange = vi.fn<(changed: boolean) => void>();

    renderForm({ initial: FLAGGING_MITIGATION, onDraftChange });

    expect(onDraftChange).not.toHaveBeenCalled();
  });

  // The narrative is edited in its own editor, apart from the fields, so an
  // edit there must count too, or leaving would lose it without asking.
  it("says nothing as the narrative opens, and changed once the narrative is edited", async () => {
    const onDraftChange = vi.fn<(changed: boolean) => void>();

    renderForm({ initial: FLAGGING_MITIGATION, narrative: SAMPLE_NARRATIVE, onDraftChange });
    await screen.findByRole("textbox", { name: "Additional narrative" });

    expect(onDraftChange).not.toHaveBeenCalled();

    await deletePart(SAMPLE_HTML_PART);

    expect(onDraftChange).toHaveBeenLastCalledWith(true);
  });

  it("says changed on an edit, and unchanged once it is undone", async () => {
    const onDraftChange = vi.fn<(changed: boolean) => void>();

    renderForm({ initial: FLAGGING_MITIGATION, onDraftChange });
    const title = screen.getByRole("textbox", { name: "Mitigation title" });

    await userEvent.type(title, "x");
    expect(onDraftChange).toHaveBeenLastCalledWith(true);

    await userEvent.type(title, "{Backspace}");
    expect(onDraftChange).toHaveBeenLastCalledWith(false);
  });

  it("leaves out its own read-only note when the page explains it, and holds Save", () => {
    renderForm({ initial: FLAGGING_MITIGATION, readOnly: true, readOnlyExplained: true });

    expect(screen.queryByText("Read-only draft")).toBeNull();
    expect(screen.getByRole("button", { name: "Save mitigation" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
