/**
 * RiskScoreBadge Component Tests
 */

import fs from "node:fs";
import path from "node:path";

import { describe, expect, expectTypeOf, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import type { RiskScore } from "@/lib/safety";
import { assessment } from "@/test/safetyFile";
import RiskScoreBadge from "./RiskScoreBadge";
import classes from "./RiskScoreBadge.module.css";
import { blocksGoLive, RISK_COLOUR_NAMES, riskLevelColour } from "./riskLevelColour";

const LEVELS = [1, 2, 3, 4, 5] as const;

/** One sample assessment at each level, from the shared sample matrix. */
const AT_LEVEL = {
  1: assessment(1, 1),
  2: assessment(3, 1),
  3: assessment(3, 3),
  4: assessment(4, 3),
  5: assessment(5, 5),
} as const;

describe("riskLevelColour", () => {
  it("gives each level its own NHS fill, with dark text", () => {
    expect(LEVELS.map((level) => riskLevelColour(level).bg)).toEqual([
      "var(--risk-1-color)",
      "var(--risk-2-color)",
      "var(--risk-3-color)",
      "var(--risk-4-color)",
      "var(--risk-5-color)",
    ]);
    for (const level of LEVELS) {
      expect(riskLevelColour(level).text).toBe("var(--status-text-dark)");
    }
  });

  it("names each level's colour and its hex, as NHS Digital publishes them", () => {
    expect(
      LEVELS.map((level) => [RISK_COLOUR_NAMES[level], riskLevelColour(level).hex]),
    ).toEqual([
      ["Mint green", "#9efeb5"],
      ["Yellow", "#ffff66"],
      ["Peach", "#fabf8f"],
      ["Dusky pink", "#d99594"],
      ["Dark orange", "#e36c0a"],
    ]);
  });

  it("gives the go-live border to levels 4 and 5 only", () => {
    expect(LEVELS.map(blocksGoLive)).toEqual([false, false, false, true, true]);
    expect(LEVELS.map((level) => riskLevelColour(level).blocksGoLive)).toEqual([
      false,
      false,
      false,
      true,
      true,
    ]);
  });

  it("takes only a level on the 1 to 5 scale", () => {
    // A 0 or a 6 would otherwise be drawn in the colour of an acceptable
    // risk; the type stops it compiling.
    expectTypeOf(riskLevelColour).parameter(0).toEqualTypeOf<RiskScore>();
  });
});

describe("RiskScoreBadge", () => {
  it.each(LEVELS)("draws level %i in its own fill and dark text", (level) => {
    renderWithMantine(<RiskScoreBadge assessment={AT_LEVEL[level]} />);

    const badge = document.querySelector<HTMLElement>(".mantine-Badge-root");
    expect(badge?.style.getPropertyValue("--badge-bg")).toBe(`var(--risk-${level}-color)`);
    expect(badge).toHaveTextContent(String(level));
    expect(
      screen.getByRole("img", { name: new RegExp(`^Risk level ${level},`) }),
    ).toBeVisible();
  });

  it.each([
    ["full", false],
    ["compact", true],
  ] as const)("puts the go-live border on levels 4 and 5 only, %s", (_form, compact) => {
    // The class is a real name, so a missing module cannot make every
    // badge pass as border-free.
    const borderClass = classes.blocksGoLive ?? "";
    expect(borderClass).toMatch(/\S/);

    const borders = LEVELS.map((level) => {
      const { unmount } = renderWithMantine(
        <RiskScoreBadge assessment={AT_LEVEL[level]} compact={compact} />,
      );
      const badge = document.querySelector<HTMLElement>(".mantine-Badge-root");
      const has = badge?.classList.contains(borderClass) ?? null;
      unmount();

      return has;
    });

    expect(borders).toEqual([false, false, false, true, true]);
  });

  it("draws the border as an inset shadow, so a bordered badge is no bigger", () => {
    const css = fs.readFileSync(
      path.join(import.meta.dirname, "RiskScoreBadge.module.css"),
      "utf8",
    );
    const rule = /\.blocksGoLive\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(rule).toMatch(
      /box-shadow:\s*inset 0 0 0 0\.125rem var\(--risk-blocks-go-live-border\)/,
    );
    expect(rule).not.toMatch(/(^|[^-])border\s*:/);
  });

  it("says an unassessed residual is not yet assessed, as text and not a badge", () => {
    renderWithMantine(<RiskScoreBadge assessment={null} withScores />);

    expect(screen.getByText("Not yet assessed")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows the derived level's number and word together", () => {
    renderWithMantine(<RiskScoreBadge assessment={assessment(4, 3)} />);
    expect(
      screen.getByRole("img", { name: /^Risk level 4, Mandatory elimination/ }),
    ).toHaveTextContent(/^4\s*Mandatory elimination$/);
  });

  it("puts the words beside the badge as text, so a long one wraps", () => {
    // A badge never wraps, and "Acceptable if cost of reduction exceeds
    // benefit" in one ran past the edge of a half-width card.
    renderWithMantine(<RiskScoreBadge assessment={assessment(4, 1)} />);

    expect(screen.getByText("2")).toBeInTheDocument();
    expect(
      screen.getByText("Acceptable if cost of reduction exceeds benefit"),
    ).toBeInTheDocument();
  });

  it("names the level and both scores for a screen reader", () => {
    renderWithMantine(<RiskScoreBadge assessment={assessment(4, 1)} />);
    expect(
      screen.getByLabelText(
        "Risk level 2, Acceptable if cost of reduction exceeds benefit: " +
          "severity 4, likelihood 1",
      ),
    ).toBeInTheDocument();
  });

  it("shows the level it is given, and never works one out", () => {
    // A level the matrix would never give for these scores: the badge
    // shows it as it came, since the server is the only matrix (TH-008).
    renderWithMantine(
      <RiskScoreBadge
        assessment={{ severity: 1, likelihood: 1, risk_level: 5, risk_label: "Unacceptable" }}
      />,
    );
    expect(
      screen.getByRole("img", { name: /^Risk level 5, Unacceptable/ }),
    ).toBeInTheDocument();
  });

  it("shows the severity and likelihood in front, with withScores", () => {
    renderWithMantine(<RiskScoreBadge assessment={assessment(4, 3)} withScores />);

    expect(
      screen.getByRole("img", { name: /^Risk level 4, Mandatory elimination/ }),
    ).toHaveTextContent(/^S4 L3\s*4\s*Mandatory elimination$/);
  });

  describe("compact, for a table", () => {
    it("shows the level's number alone", () => {
      renderWithMantine(<RiskScoreBadge assessment={assessment(4, 1)} compact />);

      expect(screen.getByText("2")).toBeInTheDocument();
      expect(screen.queryByText(/Acceptable if cost of reduction/)).not.toBeInTheDocument();
    });

    it("still names the level and both scores for a screen reader", () => {
      renderWithMantine(<RiskScoreBadge assessment={assessment(4, 1)} compact />);

      expect(
        screen.getByLabelText(
          "Risk level 2, Acceptable if cost of reduction exceeds benefit: " +
            "severity 4, likelihood 1",
        ),
      ).toBeInTheDocument();
    });

    it("shows the level's words on hover", async () => {
      const user = userEvent.setup();
      renderWithMantine(<RiskScoreBadge assessment={assessment(4, 3)} compact />);

      await user.hover(screen.getByText("4"));

      expect(await screen.findByText(/Mandatory elimination: severity 4/)).toBeInTheDocument();
    });
  });
});
