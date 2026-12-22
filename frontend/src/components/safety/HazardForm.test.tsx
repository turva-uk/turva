/**
 * HazardForm Component Tests
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  blankHazard,
  hazardDraftFrom,
  type Assessment,
  type HazardInput,
  type NarrativeParts,
} from "@/lib/safety";
import { renderWithMantine } from "@/test/test-utils";
import {
  assessment,
  MITIGATED_HAZARD,
  SAMPLE_HAZARD_OPTIONS,
  SAMPLE_RESPONSIBLE,
  samplePreview,
} from "@/test/safetyFile";

import {
  SAMPLE_HTML_PART,
  SAMPLE_PLAIN_PART,
} from "@/components/markdown-editor/sampleDocument";
import { deletePart, keptOrWritten, SAMPLE_NARRATIVE, unlockPart } from "@/test/narrativeParts";
import HazardForm from "./HazardForm";
import type { PreviewAssessment } from "./useAssessmentPreview";

function renderForm({
  initial = hazardDraftFrom(MITIGATED_HAZARD),
  preview = vi.fn<PreviewAssessment>(samplePreview),
  onSubmit = vi.fn<(hazard: HazardInput) => void>(),
  error = null as string | null,
  narrative = undefined as NarrativeParts | undefined,
  onProblems = vi.fn<(count: number, narrativeRefused: boolean) => void>(),
} = {}) {
  renderWithMantine(
    <HazardForm
      initial={initial}
      options={SAMPLE_HAZARD_OPTIONS}
      responsible={SAMPLE_RESPONSIBLE}
      previewAssessment={preview}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
      error={error}
      narrative={narrative}
      onProblems={onProblems}
    />,
  );

  return { preview, onSubmit, onProblems };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The initial assessment's likelihood select: the first of the two. */
function initialLikelihood(): HTMLElement {
  const [first] = screen.getAllByLabelText(/^Likelihood/);
  if (!first) throw new Error("No likelihood select");

  return first;
}

describe("HazardForm", () => {
  it("says the draft turned read-only as an alert, since it happens while somebody works", () => {
    renderWithMantine(
      <HazardForm
        initial={hazardDraftFrom(MITIGATED_HAZARD)}
        options={SAMPLE_HAZARD_OPTIONS}
        responsible={SAMPLE_RESPONSIBLE}
        previewAssessment={vi.fn<PreviewAssessment>(samplePreview)}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        readOnly
      />,
    );

    expect(screen.getByRole("alert", { name: "Read-only draft" })).toHaveTextContent(
      "Your opened draft is retained; no save is enabled.",
    );
  });

  it("heads its fields with an h2 that also names the group", () => {
    renderForm();

    const group = screen.getByRole("group", { name: "Hazard details" });
    const heading = screen.getByRole("heading", { name: "Hazard details", level: 2 });
    expect(heading.closest("legend")?.parentElement).toBe(group);
  });

  it.each(["Your initial assessment", "Your residual assessment"])(
    "heads the %s card with an h2 that also names its group",
    (title) => {
      renderForm();

      const heading = screen.getByRole("heading", { name: title, level: 2 });

      expect(screen.getByRole("group", { name: title })).toContainElement(heading);
    },
  );

  it("says a residual score is higher as soon as it is chosen, until a justification says why", async () => {
    renderForm({ initial: { ...hazardDraftFrom(MITIGATED_HAZARD), justification: "" } });

    // Nothing is said while the residual is lower than the initial assessment.
    expect(screen.queryByText(/Higher than your initial/)).toBeNull();
    expect(screen.queryByText(/cannot exceed the initial/)).toBeNull();

    const [, residualLikelihood] = screen.getAllByRole("combobox", { name: /^Likelihood/ });
    if (!residualLikelihood) throw new Error("No residual likelihood select");
    await userEvent.click(residualLikelihood);
    await userEvent.click(await screen.findByRole("option", { name: /^5/ }));

    expect(screen.getByText(/^Higher than your initial likelihood\./)).toBeVisible();
    expect(screen.getByRole("textbox", { name: /^Risk justification/ })).toBeRequired();

    await userEvent.type(
      screen.getByRole("textbox", { name: /^Risk justification/ }),
      "Fictional: the alert adds to alert fatigue.",
    );

    expect(screen.queryByText(/Higher than your initial/)).toBeNull();
  });

  it("puts its fields in HazardDetail's order", async () => {
    renderForm();
    await screen.findByRole("textbox", { name: "Additional narrative" });

    const fields = [
      screen.getByRole("textbox", { name: "Hazard title" }),
      screen.getByRole("combobox", { name: "Hazard status" }),
      screen.getByRole("combobox", { name: "Responsible person" }),
      screen.getByRole("textbox", { name: "Cause" }),
      screen.getByRole("textbox", { name: "Effect on the care pathway" }),
      screen.getByRole("textbox", { name: "Potential harm" }),
      // The initial assessment's severity, then the residual one's.
      ...screen.getAllByRole("combobox", { name: /^Severity/ }),
      screen.getByRole("textbox", { name: "Risk justification or closure reason" }),
      screen.getByRole("textbox", { name: "Additional narrative" }),
    ];
    const onScreen = [...fields].sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );

    expect(onScreen).toEqual(fields);
  });

  it.each([
    [["MIT-001", "MIT-002"], /^Linked mitigations \(MIT-001, MIT-002\) do not change here/],
    [[], /^No mitigations are linked to this hazard/],
  ])("says what it does not change, given mitigations %j", (linkedMitigations, words) => {
    renderWithMantine(
      <HazardForm
        initial={hazardDraftFrom(MITIGATED_HAZARD)}
        options={SAMPLE_HAZARD_OPTIONS}
        responsible={SAMPLE_RESPONSIBLE}
        previewAssessment={samplePreview}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        linkedMitigations={linkedMitigations}
      />,
    );

    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByText(/^Version|reference/i)).not.toBeInTheDocument();
  });

  it("shows scores to compare with just above the initial assessment, without filling them in", () => {
    renderWithMantine(
      <HazardForm
        options={SAMPLE_HAZARD_OPTIONS}
        responsible={SAMPLE_RESPONSIBLE}
        previewAssessment={samplePreview}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        comparison={<p>The supplier scored this 4 and 1</p>}
      />,
    );

    const comparison = screen.getByText("The supplier scored this 4 and 1");
    const [initialSeverity] = screen.getAllByRole("combobox", { name: /^Severity/ });
    const harm = screen.getByRole("textbox", { name: "Potential harm" });

    expect(
      harm.compareDocumentPosition(comparison) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      comparison.compareDocumentPosition(initialSeverity as Node) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    for (const score of screen.getAllByRole("combobox", { name: /^(Severity|Likelihood)/ })) {
      expect(score).toHaveValue("");
    }
  });

  describe("the level shown", () => {
    it("is the one the server gives each assessment", async () => {
      const { preview } = renderForm();

      expect(
        await screen.findByRole("img", { name: /^Risk level 3, Undesirable/ }),
      ).toHaveTextContent(/^3\s*Undesirable$/);
      // The scores are in the boxes above, so the preview does not repeat them.
      expect(screen.queryByText(/^S\d L\d$/)).toBeNull();
      expect(
        await screen.findByRole("img", {
          name: /^Risk level 2, Acceptable if cost of reduction exceeds benefit/,
        }),
      ).toBeInTheDocument();
      expect(preview).toHaveBeenCalledWith(4, 3, expect.any(AbortSignal));
      expect(preview).toHaveBeenCalledWith(4, 1, expect.any(AbortSignal));
    });

    it("is asked for again when a score changes", async () => {
      const user = userEvent.setup();
      const { preview } = renderForm();
      await screen.findByRole("img", { name: /^Risk level 3,/ });

      await user.click(initialLikelihood());
      await user.click(await screen.findByRole("option", { name: "1 - Very low" }));

      expect(preview).toHaveBeenLastCalledWith(4, 1, expect.any(AbortSignal));
      await waitFor(() =>
        expect(screen.getAllByRole("img", { name: /^Risk level 2,/ })).toHaveLength(2),
      );
    });

    it("says it is being worked out until the server answers, never showing one of its own", () => {
      renderForm({
        preview: vi.fn<PreviewAssessment>(() => new Promise<Assessment>(() => {})),
      });

      expect(screen.getByText("Working out the initial risk level")).toBeInTheDocument();
      expect(screen.getByText("Working out the residual risk level")).toBeInTheDocument();
      expect(screen.queryByRole("img", { name: /^Risk level/ })).not.toBeInTheDocument();
    });

    it("never shows a late answer against scores it was not for", async () => {
      const user = userEvent.setup();
      let answerTheFirst: (value: Assessment) => void = () => {};
      const preview = vi.fn<PreviewAssessment>((severity, likelihood) =>
        severity === 4 && likelihood === 3
          ? new Promise<Assessment>((resolve) => {
              answerTheFirst = resolve;
            })
          : samplePreview(severity, likelihood),
      );
      renderForm({
        initial: {
          ...blankHazard("cso@example.nhs.uk"),
          initial: { severity: 4, likelihood: 3 },
        },
        preview,
      });

      await user.click(initialLikelihood());
      await user.click(await screen.findByRole("option", { name: "1 - Very low" }));
      await screen.findAllByRole("img", { name: /^Risk level/ });

      answerTheFirst(assessment(4, 3));
      await Promise.resolve();

      expect(screen.queryByRole("img", { name: /^Risk level 3,/ })).not.toBeInTheDocument();
    });

    it("says so when the server cannot be asked", async () => {
      renderForm({
        preview: vi.fn<PreviewAssessment>(() => Promise.reject(new Error("offline"))),
      });

      expect(await screen.findAllByText(/could not work out the risk level/)).toHaveLength(2);
    });

    it("asks Turva's assessment-preview route when no stand-in is given", async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        headers: new Headers({ "Content-Type": "application/json" }),
        json: async () => assessment(3, 3),
      } as unknown as Response);
      vi.stubGlobal("fetch", fetchMock);

      renderWithMantine(
        <HazardForm
          initial={{
            ...blankHazard("cso@example.nhs.uk"),
            initial: { severity: 3, likelihood: 3 },
          }}
          options={SAMPLE_HAZARD_OPTIONS}
          responsible={SAMPLE_RESPONSIBLE}
          onSubmit={vi.fn()}
          onCancel={vi.fn()}
        />,
      );

      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith(
          "/api/v1/assessment-preview/?severity=3&likelihood=3",
          expect.objectContaining({ method: "GET" }),
        ),
      );
    });
  });

  describe("what it sends", () => {
    it("holds severity and likelihood, and no risk level", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm();
      await screen.findAllByRole("img", { name: /^Risk level/ });

      await user.click(screen.getByRole("button", { name: "Save hazard" }));

      expect(onSubmit).toHaveBeenCalledTimes(1);
      const sent = onSubmit.mock.calls[0]![0];
      expect(sent.initial).toEqual({ severity: 4, likelihood: 3 });
      expect(sent.residual).toEqual({ severity: 4, likelihood: 1 });
      expect(JSON.stringify(sent)).not.toMatch(/risk_level|risk_label/);
    });

    it("does not send an empty hazard, showing each error beside its field and reporting the count", async () => {
      const user = userEvent.setup();
      const { onSubmit, onProblems } = renderForm({ initial: blankHazard() });

      await user.click(screen.getByRole("button", { name: "Save hazard" }));

      expect(onSubmit).not.toHaveBeenCalled();
      // The title, the responsible person, the cause, the effect, the harm
      // and the two initial scores: one count for each field in error.
      expect(onProblems).toHaveBeenCalledExactlyOnceWith(7, false);
      expect(screen.getByRole("textbox", { name: "Hazard title" })).toHaveAccessibleDescription(
        /Give the hazard a title\./,
      );
      expect(screen.getByText("Choose the person responsible for this hazard.")).toBeVisible();
      expect(screen.getByRole("textbox", { name: "Cause" })).toHaveAccessibleDescription(
        /Say what could cause this hazard\./,
      );
      expect(
        screen.getByRole("textbox", { name: "Effect on the care pathway" }),
      ).toHaveAccessibleDescription(/Say what happens to the care process\./);
      expect(
        screen.getByRole("textbox", { name: "Potential harm" }),
      ).toHaveAccessibleDescription(/Say what harm could follow\./);
      expect(screen.getAllByText("Choose a severity score.")).toHaveLength(1);
      // No list of problems at the bottom: the page says how many.
      expect(screen.queryByRole("alert", { name: "Hazard validation problems" })).toBeNull();
    });

    it("reports the count again on every press that finds a problem", async () => {
      const user = userEvent.setup();
      const { onProblems } = renderForm({
        initial: { ...hazardDraftFrom(MITIGATED_HAZARD), title: "" },
      });

      await user.click(screen.getByRole("button", { name: "Save hazard" }));
      await user.click(screen.getByRole("button", { name: "Save hazard" }));

      expect(onProblems).toHaveBeenCalledTimes(2);
      expect(onProblems).toHaveBeenLastCalledWith(1, false);
    });

    it("asks for a closure reason beside the field on a closed hazard", async () => {
      const user = userEvent.setup();
      const { onSubmit, onProblems } = renderForm({
        initial: { ...hazardDraftFrom(MITIGATED_HAZARD), status: "closed", justification: "" },
      });

      await user.click(screen.getByRole("button", { name: "Save hazard" }));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(onProblems).toHaveBeenCalledExactlyOnceWith(1, false);
      expect(
        screen.getByRole("textbox", { name: /^Risk justification or closure reason/ }),
      ).toHaveAccessibleDescription(/A closed hazard needs a justification\./);
    });

    it("sends an unassessed residual as null while the hazard is open (layout rule 14)", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({
        initial: {
          ...hazardDraftFrom(MITIGATED_HAZARD),
          residual: { severity: null, likelihood: null },
        },
      });

      expect(
        screen.getByText(/^Leave this blank until this hazard's mitigations/),
      ).toBeVisible();
      expect(screen.getByText("Not yet assessed. No risk level is assumed.")).toBeVisible();
      const [, residualSeverity] = screen.getAllByRole("combobox", { name: /^Severity/ });
      expect(residualSeverity).not.toBeRequired();

      await user.click(screen.getByRole("button", { name: "Save hazard" }));

      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0]![0].residual).toBeNull();
    });

    it("badges a risk with no scores chosen as not scored, on both assessments", () => {
      renderForm({
        initial: {
          ...hazardDraftFrom(MITIGATED_HAZARD),
          initial: { severity: null, likelihood: null },
          residual: { severity: null, likelihood: null },
        },
      });

      for (const stage of ["initial", "residual"]) {
        const preview = screen.getByTestId(`${stage}-not-scored`);
        const badge = within(preview).getByText("Not scored").closest(".mantine-Badge-root");
        expect(badge).not.toBeNull();
        // Never a risk level's colour, so it cannot read as a low risk.
        expect(badge?.getAttribute("style") ?? "").not.toMatch(
          /--(risk-[1-5]|success|warning|alert|neutral)-color/,
        );
      }
    });

    it("clears a saved residual score by choosing it again while the hazard is open", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm();
      const [, residualSeverity] = screen.getAllByRole("combobox", { name: /^Severity/ });
      const [, residualLikelihood] = screen.getAllByRole("combobox", { name: /^Likelihood/ });

      await user.click(residualSeverity!);
      await user.click(await screen.findByRole("option", { name: "4 - Major" }));

      // One score cleared alone keeps the other.
      expect(residualSeverity).toHaveValue("");
      expect(residualLikelihood).toHaveValue("1 - Very low");
      expect(
        screen.getAllByText(
          "Select both scores to see the derived risk. No low-risk value is assumed.",
        ),
      ).toHaveLength(1);

      await user.click(residualLikelihood!);
      await user.click(await screen.findByRole("option", { name: "1 - Very low" }));

      expect(residualLikelihood).toHaveValue("");
      expect(screen.getByText("Not yet assessed. No risk level is assumed.")).toBeVisible();
      expect(screen.queryByRole("button", { name: /^Clear the .* assessment$/ })).toBeNull();
      await user.click(screen.getByRole("button", { name: "Save hazard" }));

      expect(onSubmit.mock.calls[0]![0].residual).toBeNull();
    });

    it("keeps a chosen initial score when it is chosen again, since the initial assessment is required", async () => {
      const user = userEvent.setup();
      renderForm();
      const [initialSeverity] = screen.getAllByRole("combobox", { name: /^Severity/ });

      await user.click(initialSeverity!);
      await user.click(await screen.findByRole("option", { name: "4 - Major" }));

      expect(initialSeverity).toHaveValue("4 - Major");
      expect(initialLikelihood()).toHaveValue("3 - Medium");
    });

    it("refuses one residual score without the other, on the empty box", async () => {
      const user = userEvent.setup();
      const { onSubmit } = renderForm({
        initial: {
          ...hazardDraftFrom(MITIGATED_HAZARD),
          residual: { severity: 2, likelihood: null },
        },
      });

      await user.click(screen.getByRole("button", { name: "Save hazard" }));

      expect(onSubmit).not.toHaveBeenCalled();
      expect(
        screen.getByText(
          "Choose a likelihood score too, or clear both to leave this assessment for later.",
        ),
      ).toBeVisible();
    });

    it.each(["closed", "transferred"] as const)(
      "refuses a %s hazard with no residual, on both residual boxes",
      async (status) => {
        const user = userEvent.setup();
        const { onSubmit } = renderForm({
          initial: {
            ...hazardDraftFrom(MITIGATED_HAZARD),
            status,
            justification: "Fictional reason.",
            residual: { severity: null, likelihood: null },
          },
        });

        expect(
          screen.getByText(
            `Choose the residual severity. A ${status} hazard needs its residual risk assessed.`,
          ),
        ).toBeVisible();
        expect(
          screen.getByText(
            `Choose the residual likelihood. A ${status} hazard needs its residual risk assessed.`,
          ),
        ).toBeVisible();
        // Leaving it blank is not an option once the hazard is closed or transferred.
        expect(screen.queryByText(/^Leave this blank until/)).toBeNull();

        await user.click(screen.getByRole("button", { name: "Save hazard" }));
        expect(onSubmit).not.toHaveBeenCalled();
      },
    );

    it("shows the save's own error", () => {
      renderForm({ error: "Somebody else saved this file after you opened it." });

      expect(
        screen.getByText("Somebody else saved this file after you opened it."),
      ).toBeInTheDocument();
    });
  });

  it("sends the narrative as its parts, and an unlocked part only once it is ticked", async () => {
    const { onSubmit, onProblems } = renderForm({ narrative: SAMPLE_NARRATIVE });

    await deletePart(SAMPLE_HTML_PART);
    await unlockPart(SAMPLE_PLAIN_PART);
    const box = await screen.findByRole("checkbox", { name: "I have checked this part" });

    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

    expect(onSubmit).not.toHaveBeenCalled();
    // The page says one part needs attention and takes the focus; the box
    // keeps its error.
    expect(onProblems).toHaveBeenCalledExactlyOnceWith(1, false);
    expect(box).not.toHaveFocus();
    expect(await screen.findByText(/Tick this box/)).toBeInTheDocument();

    await userEvent.click(box);
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const sent = onSubmit.mock.calls[0]![0];
    expect(keptOrWritten(sent.narrative)).toEqual([0, 1, 2, "written"]);
    // The stored text is never sent back: only the parts are (ADR 0014).
    expect(sent).not.toHaveProperty("body");
  });

  it("counts an unticked part and a missing field together", async () => {
    const { onSubmit, onProblems } = renderForm({
      initial: { ...hazardDraftFrom(MITIGATED_HAZARD), owner: "" },
      narrative: SAMPLE_NARRATIVE,
    });

    await unlockPart(SAMPLE_PLAIN_PART);
    await screen.findByRole("checkbox", { name: "I have checked this part" });
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onProblems).toHaveBeenCalledExactlyOnceWith(2, false);
    expect(await screen.findByText(/Tick this box/)).toBeInTheDocument();
    expect(screen.getByText("Choose the person responsible for this hazard.")).toBeVisible();
  });

  it("leaves an unchanged narrative out of the save, so it is kept as stored", async () => {
    const { onSubmit } = renderForm({ narrative: SAMPLE_NARRATIVE });

    await userEvent.type(screen.getByRole("textbox", { name: "Hazard title" }), " edited");
    await userEvent.click(screen.getByRole("button", { name: "Save hazard" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty("narrative");
    expect(onSubmit.mock.calls[0]![0]).not.toHaveProperty("body");
  });
});

describe("telling the page when the draft changes", () => {
  function withDraftChange() {
    const onDraftChange = vi.fn<(changed: boolean) => void>();

    renderWithMantine(
      <HazardForm
        initial={hazardDraftFrom(MITIGATED_HAZARD)}
        options={SAMPLE_HAZARD_OPTIONS}
        responsible={SAMPLE_RESPONSIBLE}
        previewAssessment={vi.fn<PreviewAssessment>(samplePreview)}
        onSubmit={vi.fn()}
        onDraftChange={onDraftChange}
        onCancel={vi.fn()}
      />,
    );

    return onDraftChange;
  }

  it("says nothing as the form opens", async () => {
    const onDraftChange = withDraftChange();

    await screen.findByRole("textbox", { name: "Hazard title" });

    expect(onDraftChange).not.toHaveBeenCalled();
  });

  it("says changed on an edit, and unchanged once it is undone", async () => {
    const onDraftChange = withDraftChange();
    const title = await screen.findByRole("textbox", { name: "Hazard title" });

    await userEvent.type(title, "x");
    expect(onDraftChange).toHaveBeenLastCalledWith(true);

    await userEvent.type(title, "{Backspace}");
    expect(onDraftChange).toHaveBeenLastCalledWith(false);
  });

  // The narrative is edited in its own editor, apart from the fields, so an
  // edit there must count too, or leaving would lose it without asking.
  it("says nothing as the narrative opens, and changed once the narrative is edited", async () => {
    const onDraftChange = vi.fn<(changed: boolean) => void>();

    renderWithMantine(
      <HazardForm
        initial={hazardDraftFrom(MITIGATED_HAZARD)}
        options={SAMPLE_HAZARD_OPTIONS}
        previewAssessment={vi.fn<PreviewAssessment>(samplePreview)}
        onSubmit={vi.fn()}
        onDraftChange={onDraftChange}
        onCancel={vi.fn()}
        narrative={SAMPLE_NARRATIVE}
        responsible={SAMPLE_RESPONSIBLE}
      />,
    );
    await screen.findByRole("textbox", { name: "Additional narrative" });

    expect(onDraftChange).not.toHaveBeenCalled();

    await deletePart(SAMPLE_HTML_PART);

    expect(onDraftChange).toHaveBeenLastCalledWith(true);
  });

  it("counts a changed score as a change", async () => {
    const onDraftChange = withDraftChange();

    await userEvent.click(initialLikelihood());
    await userEvent.click(await screen.findByRole("option", { name: /^1 / }));

    expect(onDraftChange).toHaveBeenLastCalledWith(true);
  });
});

describe("a read-only form the page explains", () => {
  it("leaves out its own read-only note, and holds Save", async () => {
    renderWithMantine(
      <HazardForm
        initial={hazardDraftFrom(MITIGATED_HAZARD)}
        options={SAMPLE_HAZARD_OPTIONS}
        responsible={SAMPLE_RESPONSIBLE}
        previewAssessment={vi.fn<PreviewAssessment>(samplePreview)}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        readOnly
        readOnlyExplained
      />,
    );

    await screen.findByRole("textbox", { name: "Hazard title" });

    expect(screen.queryByText("Read-only draft")).toBeNull();
    expect(screen.getByRole("button", { name: "Save hazard" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
