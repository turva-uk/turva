/**
 * HazardTable Component Tests
 */

import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithRouter } from "@/test/test-utils";
import {
  BLOCKING_HAZARD,
  MITIGATED_HAZARD,
  UNASSESSED_HAZARD,
  PROMOTED_HAZARD,
  RAISED_HAZARD,
  SAMPLE_HAZARDS,
} from "@/test/safetyFile";
import HazardTable from "./HazardTable";

describe("HazardTable", () => {
  it("lists each hazard with its derived levels", () => {
    renderWithRouter(<HazardTable hazards={SAMPLE_HAZARDS} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows).toHaveLength(SAMPLE_HAZARDS.length);

    const [firstRow] = rows;
    if (!firstRow) throw new Error("The table has no rows");
    expect(firstRow).toHaveTextContent("HAZ-001");
    const first = within(firstRow);
    expect(first.getByLabelText(/^Risk level 4, Mandatory elimination/)).toHaveTextContent(
      /^S\d L\d\s*4\s*Mandatory elimination$/,
    );
    expect(
      first.getByLabelText(/^Risk level 2, Acceptable if cost of reduction exceeds benefit/),
    ).toHaveTextContent(/^S\d L\d\s*2\s*Acceptable if cost of reduction exceeds benefit$/);
  });

  it("says when a residual risk is higher than the initial one", () => {
    renderWithRouter(<HazardTable hazards={[RAISED_HAZARD]} />);
    expect(screen.getByText("Higher than initial")).toBeInTheDocument();
  });

  it("says nothing extra for residual risks reduced or unchanged", () => {
    renderWithRouter(<HazardTable hazards={SAMPLE_HAZARDS} />);
    expect(screen.queryByText("Higher than initial")).toBeNull();
  });

  it("shows where each hazard stands, a closed one included", () => {
    renderWithRouter(<HazardTable hazards={SAMPLE_HAZARDS} />);

    expect(screen.getAllByText("Open")).toHaveLength(2);
    expect(screen.getByText("Closed")).toBeInTheDocument();
  });

  it("keeps the status column wide enough that no status splits mid-word", () => {
    // 11rem, which the test environment reports in pixels.
    renderWithRouter(<HazardTable hazards={SAMPLE_HAZARDS} />);

    expect(screen.getByRole("columnheader", { name: /Status/ })).toHaveStyle({
      width: "176px",
    });
  });

  it("shows a status Turva does not know as it came, not as another", () => {
    const [hazard] = SAMPLE_HAZARDS;
    if (!hazard) throw new Error("No sample hazard");
    renderWithRouter(<HazardTable hazards={[{ ...hazard, status: "under review" }]} />);

    expect(screen.getByText("under review")).toBeInTheDocument();
    expect(screen.queryByText("Open")).not.toBeInTheDocument();
  });

  it("shows each level with the scores it came from and its words", () => {
    // As the safety file page's hazard log always has: a reader sees
    // what each level was derived from without opening the hazard.
    renderWithRouter(<HazardTable hazards={[MITIGATED_HAZARD]} />);
    const row = screen.getAllByRole("row")[1];
    const { initial, residual } = MITIGATED_HAZARD;
    if (residual === null) throw new Error("The sample hazard has a residual assessment.");

    expect(row).toHaveTextContent(`S${initial.severity} L${initial.likelihood}`);
    expect(row).toHaveTextContent(initial.risk_label);
    expect(row).toHaveTextContent(`S${residual.severity} L${residual.likelihood}`);
    expect(row).toHaveTextContent(residual.risk_label);
  });

  it("searches the harm as well as the reference, title and cause", async () => {
    renderWithRouter(<HazardTable hazards={SAMPLE_HAZARDS} />);
    const [first, ...others] = SAMPLE_HAZARDS;
    if (!first) throw new Error("No sample hazards");

    await userEvent.click(screen.getByRole("button", { name: /search/i }));
    await userEvent.type(screen.getByRole("textbox", { name: /search/i }), first.harm);

    expect(screen.getByText(first.title)).toBeInTheDocument();
    for (const other of others.filter((hazard) => hazard.harm !== first.harm)) {
      expect(screen.queryByText(other.title)).not.toBeInTheDocument();
    }
  });

  it("names the table by its label for a screen reader, when given one", () => {
    renderWithRouter(
      <HazardTable hazards={SAMPLE_HAZARDS} label="Hazards recorded in this safety file" />,
    );

    expect(
      screen.getByRole("table", { name: "Hazards recorded in this safety file" }),
    ).toBeInTheDocument();
  });

  it("says an empty log is not evidence of safety", () => {
    renderWithRouter(<HazardTable hazards={[]} />);
    expect(
      screen.getByText(/An empty hazard log is not evidence of a safe system/),
    ).toBeInTheDocument();
  });

  it("reports the hazard chosen", async () => {
    const onSelect = vi.fn();
    renderWithRouter(<HazardTable hazards={SAMPLE_HAZARDS} onSelect={onSelect} />);
    await userEvent.click(screen.getByText("Reading attributed to the wrong patient"));
    expect(onSelect).toHaveBeenCalledWith(SAMPLE_HAZARDS[1]);
  });
  it("sorts by the risk level the server sent, never one worked out from the scores (TH-008)", async () => {
    // Deliberately at odds with the scores: if sorting worked a level out
    // from severity and likelihood, the order below would be reversed.
    const servedLow = {
      ...MITIGATED_HAZARD,
      id: "HAZ-101",
      title: "Served as low, scored high",
      initial: { severity: 5, likelihood: 5, risk_level: 1, risk_label: "Served low" },
    };
    const servedHigh = {
      ...MITIGATED_HAZARD,
      id: "HAZ-102",
      title: "Served as high, scored low",
      initial: { severity: 1, likelihood: 1, risk_level: 5, risk_label: "Served high" },
    };
    renderWithRouter(<HazardTable hazards={[servedHigh, servedLow]} />);

    await userEvent.click(screen.getByRole("button", { name: "Sort by Initial risk" }));

    const rows = screen.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("HAZ-101");
    expect(rows[1]).toHaveTextContent("HAZ-102");
  });

  it("shows an unassessed residual as not yet assessed, sorted with the worst (layout rule 14)", async () => {
    renderWithRouter(
      <HazardTable hazards={[MITIGATED_HAZARD, UNASSESSED_HAZARD, BLOCKING_HAZARD]} />,
    );

    const row = screen
      .getAllByRole("row")
      .find((item) => item.textContent?.includes("HAZ-004"));
    expect(row).toHaveTextContent("Not yet assessed");

    // Ascending, then descending: the unassessed hazard ranks with level 5, above level 2.
    await userEvent.click(screen.getByRole("button", { name: "Sort by Residual risk" }));
    await userEvent.click(screen.getByRole("button", { name: "Sort by Residual risk" }));
    const ids = screen
      .getAllByRole("row")
      .slice(1)
      .map((item) => /HAZ-\d{3}/.exec(item.textContent ?? "")?.[0]);
    expect(ids.indexOf("HAZ-004")).toBeLessThan(ids.indexOf("HAZ-001"));
  });

  it("names the supplier's row a hazard came from beneath its title", () => {
    renderWithRouter(<HazardTable hazards={[MITIGATED_HAZARD, PROMOTED_HAZARD]} />);

    expect(screen.getByText("From a supplier: dGC-49")).toBeInTheDocument();
    expect(screen.getAllByText(/^From a supplier/)).toHaveLength(1);
  });
});
