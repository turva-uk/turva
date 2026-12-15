import { describe, expect, it, vi } from "vitest";
import { renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { getGuidanceNote, renderWithMantine, renderWithRouter } from "@/test/test-utils";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXTRACTION,
  SAMPLE_PROCESS,
  assessment,
  samplePreview,
} from "@/test/safetyFile";
import type {
  Extraction,
  ExtractionCandidate,
  RiskScore,
  SafetyFileStatus,
} from "@/lib/safety";
import DocumentTable from "./DocumentTable";
import ExtractionReview from "./ExtractionReview";
import NextStepCard from "./NextStepCard";
import ProcessStepTable from "./ProcessStepTable";
import SafetyStatusBadge from "./SafetyStatusBadge";
import { useAssessmentPreview } from "./useAssessmentPreview";

/** A reading of one row, counted as one. */
function only(candidate: ExtractionCandidate): Extraction {
  return {
    ...SAMPLE_EXTRACTION,
    counts: { rows_seen: 1, candidates: 1, unreadable: 0 },
    candidates: [candidate],
    unreadable: [],
  };
}

describe("ahead-of-API evidence presentation (TH-001/TH-008/TH-010/TH-011)", () => {
  it.each([
    { ...SAMPLE_PROCESS, next_step: null },
    { ...SAMPLE_PROCESS, next_step: "unknown-step" },
    { steps: [], next_step: null },
    {
      next_step: null,
      steps: SAMPLE_PROCESS.steps.map((step) => ({ ...step, done: true })),
    },
    { ...SAMPLE_PROCESS, steps: [SAMPLE_PROCESS.steps[0]!, SAMPLE_PROCESS.steps[0]!] },
    { ...SAMPLE_PROCESS, steps: [{ ...SAMPLE_PROCESS.steps[0]!, id: "" }] },
  ])("does not turn inconsistent process information into completion", (process) => {
    renderWithMantine(
      <NextStepCard
        process={process}
        onOpenGuide={vi.fn()}
        action={<button>Proceed</button>}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/unavailable|inconsistent/i);
    expect(screen.queryByText("Every step of the process is complete")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("retains an unsupported status without a normal approval badge", () => {
    renderWithMantine(<SafetyStatusBadge status={"archived" as SafetyFileStatus} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/archived/);
    expect(screen.queryByText("Accepted for go-live")).not.toBeInTheDocument();
  });

  it("shows every drafted narrative field and the raw scores for comparison", async () => {
    const row = {
      ...SAMPLE_CANDIDATE,
      effect: "Specific effect retained",
      harm: "Specific harm retained",
      controls: "Specific supplier control retained",
    };
    renderWithMantine(
      <ExtractionReview
        extraction={only(row)}
        previewAssessment={samplePreview}
        onColumnMapChange={vi.fn()}
      />,
    );
    for (const value of [row.effect, row.harm, row.controls])
      expect(screen.getByText(value)).toBeInTheDocument();
    // The supplier's raw scores stay visible for comparison, on their own lines
    expect(screen.getByTestId("supplier-score-severity")).toHaveTextContent("4");
    expect(screen.getByTestId("supplier-score-likelihood")).toHaveTextContent("1");
    expect(screen.getByText(/not the original document/i)).toBeInTheDocument();
    await within(screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`)).findByText("2");
  });

  it.each([99, -1, 0.5, NaN, "0" as unknown as number])(
    "keeps an unsupported recorded column visible until an explicit mapping change: %s",
    async (cause) => {
      const onColumnMapChange = vi.fn();
      renderWithMantine(
        <ExtractionReview
          extraction={{
            ...only(SAMPLE_CANDIDATE),
            column_map: { ...SAMPLE_EXTRACTION.column_map, cause },
          }}
          previewAssessment={samplePreview}
          onColumnMapChange={onColumnMapChange}
        />,
      );
      const field = screen.getByRole("combobox", { name: "Cause" });
      expect(field).toHaveValue(`Unsupported column: ${String(cause)}`);
      expect(
        screen.getByText(`Recorded column ${String(cause)} is not in the supplier's table.`),
      ).toBeInTheDocument();
      expect(onColumnMapChange).not.toHaveBeenCalled();
      await userEvent.click(field);
      await userEvent.click(await screen.findByRole("option", { name: "None" }));
      expect(onColumnMapChange).toHaveBeenCalledExactlyOnceWith({
        ...SAMPLE_EXTRACTION.column_map,
        cause: null,
      });
      await within(screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`)).findByText("2");
    },
  );

  it("does not show contradictory process requirements as a completed row", () => {
    renderWithRouter(
      <ProcessStepTable
        steps={[
          { ...SAMPLE_PROCESS.steps[0]!, done: true, reasons: ["Evidence still missing"] },
        ]}
      />,
    );
    expect(
      screen.getByText("A process step is marked done but still has outstanding requirements."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Done")).not.toBeInTheDocument();
  });

  it.each([null, 0, 6, 2.5])(
    "reports missing/unsupported extracted scores without a request: %s",
    (severity) => {
      const preview = vi.fn(samplePreview);
      renderWithMantine(
        <ExtractionReview
          extraction={only({
            ...SAMPLE_CANDIDATE,
            supplier_assessment: { severity, likelihood: 1 },
          })}
          previewAssessment={preview}
          onColumnMapChange={vi.fn()}
        />,
      );
      // No overall risk, and the score itself says why, never shown like a real one.
      expect(screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`)).toHaveTextContent(
        /Cannot read$/,
      );
      expect(screen.getByTestId("supplier-score-severity")).toHaveTextContent(
        severity === null ? /Cannot read$/ : /not 1 to 5$/,
      );
      expect(preview).not.toHaveBeenCalled();
    },
  );

  it("does not say an empty reading proves there were no source hazards", () => {
    renderWithMantine(
      <ExtractionReview
        extraction={{ ...SAMPLE_EXTRACTION, candidates: [], unreadable: [] }}
        previewAssessment={samplePreview}
        onColumnMapChange={vi.fn()}
      />,
    );
    // There as the reading opens, so it is standing guidance, not an interruption.
    expect(getGuidanceNote("Nothing read")).toHaveTextContent(/does not show.*no hazards/i);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("warns when the supplied source cells do not cover the table's columns", async () => {
    renderWithMantine(
      <ExtractionReview
        extraction={only({ ...SAMPLE_CANDIDATE, cells: ["Only one supplied cell"] })}
        previewAssessment={samplePreview}
        onColumnMapChange={vi.fn()}
      />,
    );
    expect(getGuidanceNote("Source row incomplete")).toHaveTextContent("This row has 1 cells");
    expect(screen.getByText("Only one supplied cell")).toBeInTheDocument();
    await within(screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`)).findByText("2");
  });

  it.each(["documents", "process"])(
    "distinguishes unavailable %s from an empty list",
    (kind) => {
      renderWithRouter(
        kind === "documents" ? (
          <DocumentTable documents={[]} error="Evidence unavailable" />
        ) : (
          <ProcessStepTable steps={[]} error="Evidence unavailable" />
        ),
      );
      expect(screen.getByText("Evidence unavailable")).toBeInTheDocument();
      expect(
        screen.queryByText(/No documents|No process steps|template has no process/),
      ).not.toBeInTheDocument();
    },
  );

  it("does not carry a preview across a changed preview source", async () => {
    const first = vi.fn(samplePreview);
    const pending = vi.fn(() => new Promise<ReturnType<typeof assessment>>(() => {}));
    const { result, rerender } = renderHook(
      ({ preview }) => useAssessmentPreview(4, 1, preview),
      { initialProps: { preview: first as typeof samplePreview } },
    );
    await waitFor(() => expect(result.current.state).toBe("ready"));
    rerender({ preview: pending });
    expect(result.current.state).toBe("working");
  });

  it("refuses unsupported scores at the shared preview boundary", () => {
    const preview = vi.fn(samplePreview);
    const { result } = renderHook(() => useAssessmentPreview(6 as RiskScore, 1, preview));
    expect(result.current.state).toBe("failed");
    expect(preview).not.toHaveBeenCalled();
  });
});
