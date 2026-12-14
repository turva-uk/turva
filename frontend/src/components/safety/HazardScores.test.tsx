/**
 * HazardScores tests: one of a hazard's own assessments, as badges.
 */

import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";

import { renderWithMantine } from "@/test/test-utils";
import { MITIGATED_HAZARD, SAMPLE_HAZARD_OPTIONS } from "@/test/safetyFile";

import HazardScores from "./HazardScores";

const TITLE = "Initial hazard scores";

describe("HazardScores", () => {
  it("shows severity, then likelihood, then risk, under a card heading", () => {
    renderWithMantine(
      <HazardScores
        title={TITLE}
        assessment={MITIGATED_HAZARD.initial}
        options={SAMPLE_HAZARD_OPTIONS}
      />,
    );
    const group = screen.getByRole("group", { name: TITLE });

    expect(within(group).getByRole("heading", { level: 2, name: TITLE })).toBeVisible();
    const rows = within(group).getAllByTestId(/^hazard-score-/);
    expect(rows.map((row) => row.dataset.testid)).toEqual([
      "hazard-score-severity",
      "hazard-score-likelihood",
      "hazard-score-risk",
    ]);
  });

  it("puts each score in a badge, with the option's words beside it and not the number twice", () => {
    renderWithMantine(
      <HazardScores
        title={TITLE}
        assessment={MITIGATED_HAZARD.initial}
        options={SAMPLE_HAZARD_OPTIONS}
      />,
    );
    const severity = screen.getByTestId("hazard-score-severity");
    const likelihood = screen.getByTestId("hazard-score-likelihood");

    expect(severity).toHaveTextContent(/^Severity:\s*4\s*Major$/);
    expect(within(severity).getByText("4").closest(".mantine-Badge-root")).not.toBeNull();
    expect(likelihood).toHaveTextContent(/^Likelihood:\s*3\s*Medium$/);
    expect(within(likelihood).getByText("3").closest(".mantine-Badge-root")).not.toBeNull();
  });

  it("shows the level the server gave, as the risk badge", () => {
    renderWithMantine(<HazardScores title={TITLE} assessment={MITIGATED_HAZARD.initial} />);

    expect(
      within(screen.getByTestId("hazard-score-risk")).getByRole("img", {
        name: /^Risk level 4, Mandatory elimination/,
      }),
    ).toBeVisible();
  });

  it("shows each score as its number alone without the options", () => {
    renderWithMantine(<HazardScores title={TITLE} assessment={MITIGATED_HAZARD.initial} />);

    expect(screen.getByTestId("hazard-score-severity")).toHaveTextContent(/^Severity:\s*4$/);
    expect(screen.getByTestId("hazard-score-likelihood")).toHaveTextContent(
      /^Likelihood:\s*3$/,
    );
  });

  it("keeps the same three lines for an assessment not made yet, each badged as not scored", () => {
    renderWithMantine(<HazardScores title="Residual hazard scores" assessment={null} />);
    const group = screen.getByRole("group", { name: "Residual hazard scores" });

    const lines: [string, string][] = [
      ["hazard-score-severity", "Severity:"],
      ["hazard-score-likelihood", "Likelihood:"],
      ["hazard-score-risk", "Risk:"],
    ];

    for (const [id, label] of lines) {
      const row = within(group).getByTestId(id);
      expect(row).toHaveTextContent(new RegExp(`^${label}\\s*Not scored$`));
      expect(within(row).getByText("Not scored").closest(".mantine-Badge-root")).not.toBeNull();
    }
    expect(within(group).getByText(/^Not yet assessed\./)).toBeVisible();
  });

  it("badges a missing score in the score badges' purple, never a risk level's colour or the neutral yellow", () => {
    renderWithMantine(<HazardScores title="Residual hazard scores" assessment={null} />);

    const risk = within(screen.getByTestId("hazard-score-risk"))
      .getByText("Not scored")
      .closest<HTMLElement>(".mantine-Badge-root");
    const style = risk?.getAttribute("style") ?? "";
    for (const colour of [
      "--risk-1-color",
      "--risk-2-color",
      "--risk-3-color",
      "--risk-4-color",
      "--risk-5-color",
      "--success-color",
      "--warning-color",
      "--alert-color",
      "--neutral-color",
    ]) {
      expect(style).not.toContain(colour);
    }
    expect(screen.queryByRole("img", { name: /^Risk level/ })).toBeNull();
  });
});
