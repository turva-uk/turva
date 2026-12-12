/**
 * badgeColours Tests
 */

import { describe, expect, it } from "vitest";

import { badgeColours } from "./badgeColours";

describe("badgeColours", () => {
  it("draws scores in the brand purple, with white text", () => {
    expect(badgeColours.score).toEqual({ bg: "primary", text: "white" });
  });

  it("never draws scores in a risk level's colour", () => {
    const riskLevelFills = [badgeColours.success, badgeColours.warning, badgeColours.alert].map(
      (colour) => colour.bg,
    );

    expect(riskLevelFills).not.toContain(badgeColours.score.bg);
  });
});
