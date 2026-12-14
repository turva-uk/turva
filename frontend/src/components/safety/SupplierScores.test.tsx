/**
 * SupplierScores tests: the supplier's scores, read only, for comparison.
 */

import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { renderWithMantine } from "@/test/test-utils";
import {
  SAMPLE_CANDIDATE,
  SAMPLE_EXTRACTION,
  SAMPLE_TWO_SCORE_PAIRS,
  samplePreview,
} from "@/test/safetyFile";
import SupplierScores from "./SupplierScores";
import { supplierRisk } from "./extractionText";

const HEADERS = SAMPLE_EXTRACTION.table.headers;
const COLUMN_MAP = SAMPLE_EXTRACTION.column_map;
const GROUP = "The supplier's scores, for comparison";

describe("SupplierScores", () => {
  it("shows the supplier's scores and the level the server gives them as badges, with nothing to edit", async () => {
    renderWithMantine(
      <SupplierScores
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );
    const group = screen.getByRole("group", { name: GROUP });

    expect(within(group).getByRole("heading", { level: 2, name: GROUP })).toBeVisible();
    expect(within(group).getByTestId("supplier-score-severity")).toHaveTextContent(
      /^Severity:\s*4$/,
    );
    expect(within(group).getByTestId("supplier-score-likelihood")).toHaveTextContent(
      /^Likelihood:\s*1$/,
    );
    expect(
      await within(group).findByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`),
    ).toHaveTextContent(/^Overall risk:\s*2$/);
    expect(within(group).getByText(/never copied into this hazard/)).toBeVisible();
    expect(within(group).queryByRole("combobox")).toBeNull();
    expect(within(group).queryByRole("textbox")).toBeNull();
  });

  it("asks the server, never a matrix in the browser, for the level", async () => {
    const preview = vi.fn(samplePreview);

    renderWithMantine(
      <SupplierScores
        item={SAMPLE_CANDIDATE}
        headers={HEADERS}
        columnMap={COLUMN_MAP}
        previewAssessment={preview}
      />,
    );

    await waitFor(() => expect(preview).toHaveBeenCalledWith(4, 1, expect.anything()));
  });

  it("says why a score was not read, and assumes no level", async () => {
    renderWithMantine(
      <SupplierScores
        item={{
          ...SAMPLE_CANDIDATE,
          supplier_assessment: { severity: null, likelihood: 1 },
          problems: ["severity_not_mapped"],
        }}
        headers={HEADERS}
        columnMap={{ ...COLUMN_MAP, severity: null }}
        previewAssessment={samplePreview}
      />,
    );

    expect(screen.getByTestId("supplier-score-severity")).toHaveTextContent(
      /^Severity:\s*Not set$/,
    );
    // The same badge as the reading pages, never a level worked out from one score.
    expect(
      await within(screen.getByTestId(`supplier-level-${SAMPLE_CANDIDATE.id}`)).findByRole(
        "img",
        {
          name: /^Cannot read\. The overall risk is worked out only from/,
        },
      ),
    ).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the supplier's own risk column, which no field reads", () => {
    renderWithMantine(
      <SupplierScores
        item={{ ...SAMPLE_CANDIDATE, cells: [...SAMPLE_CANDIDATE.cells, "Medium"] }}
        headers={[...HEADERS, "Risk rating"]}
        columnMap={COLUMN_MAP}
        previewAssessment={samplePreview}
      />,
    );

    expect(screen.getByTestId("supplier-risk-column")).toHaveTextContent(
      /^Risk rating:\s*Medium$/,
    );
  });
});

describe("supplierRisk", () => {
  it("finds no risk column in a table without one", () => {
    expect(supplierRisk(SAMPLE_CANDIDATE, HEADERS, COLUMN_MAP)).toBeNull();
  });

  it("ignores a risk heading that a field already reads", () => {
    expect(
      supplierRisk(SAMPLE_CANDIDATE, ["Risk", ...HEADERS.slice(1)], COLUMN_MAP),
    ).toBeNull();
  });

  it("takes the risk column of the pair the scores were read from", () => {
    const { candidate, headers, columnMap } = SAMPLE_TWO_SCORE_PAIRS;

    expect(supplierRisk(candidate, headers, columnMap)).toEqual({
      heading: "Residual risk Risk",
      cell: "Medium",
    });
  });

  it("does not take a heading that only contains the letters, such as Asterisk", () => {
    expect(
      supplierRisk(
        { ...SAMPLE_CANDIDATE, cells: [...SAMPLE_CANDIDATE.cells, "x"] },
        [...HEADERS, "Asterisk"],
        COLUMN_MAP,
      ),
    ).toBeNull();
  });
});

describe("SupplierScores with two score pairs", () => {
  it("gives the matching risk column, with no line naming the score columns", () => {
    const { candidate, headers, columnMap } = SAMPLE_TWO_SCORE_PAIRS;
    renderWithMantine(
      <SupplierScores
        item={candidate}
        headers={headers}
        columnMap={columnMap}
        previewAssessment={samplePreview}
      />,
    );

    expect(screen.queryByText(/From the supplier's columns/)).toBeNull();
    expect(screen.getByTestId("supplier-risk-column")).toHaveTextContent(
      /^Residual risk Risk:\s*Medium$/,
    );
  });
});
