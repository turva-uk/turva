import { afterEach, describe, expect, it } from "vitest";

import { applyRiskColourSet, isRiskColourSet, riskColourSetFrom } from "./riskColourSet";

afterEach(() => {
  delete document.documentElement.dataset["riskColours"];
});

describe("riskColourSetFrom", () => {
  it.each(["colour-blind", "nhs"] as const)("reads %s from the session's display", (set) => {
    expect(riskColourSetFrom({ risk_colours: set })).toBe(set);
  });

  it.each([
    ["no display", undefined],
    ["a null display", null],
    ["a display without the setting", {}],
    ["an unknown set", { risk_colours: "color-blind" }],
    ["a set in capitals", { risk_colours: "NHS" }],
    ["a number", { risk_colours: 1 }],
    ["a string display", "nhs"],
  ])("gives the colour-blind friendly default for %s", (_case, display) => {
    expect(riskColourSetFrom(display)).toBe("colour-blind");
  });
});

describe("isRiskColourSet", () => {
  it("accepts only the two sets' names", () => {
    expect(["colour-blind", "nhs", "", "NHS", null].map(isRiskColourSet)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});

describe("applyRiskColourSet", () => {
  it("marks the page with the chosen set, for the stylesheet to read", () => {
    applyRiskColourSet("nhs");
    expect(document.documentElement).toHaveAttribute("data-risk-colours", "nhs");

    applyRiskColourSet("colour-blind");
    expect(document.documentElement).toHaveAttribute("data-risk-colours", "colour-blind");
  });
});
