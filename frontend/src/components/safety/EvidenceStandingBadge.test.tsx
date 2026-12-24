/**
 * EvidenceStandingBadge Component Tests
 */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { badgeColours } from "@/components/badge/badgeColours";
import { expectInlineStyle, renderWithMantine } from "@/test/test-utils";

import EvidenceStandingBadge from "./EvidenceStandingBadge";

/** The fill a badge is drawn with, from the style Mantine puts on its root. */
function fill(label: string): string {
  const badge = screen.getByText(label).closest<HTMLElement>(".mantine-Badge-root");
  if (!badge) throw new Error(`No badge says ${label}`);

  return badge.style.getPropertyValue("--badge-bg");
}

describe("EvidenceStandingBadge", () => {
  it.each([
    ["waiting", "Waiting"],
    ["verified", "Verified"],
    ["returned", "Returned"],
    ["replaced", "Replaced"],
  ] as const)("shows %s as %s", (standing, label) => {
    renderWithMantine(<EvidenceStandingBadge standing={standing} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("gives only verified the success colour", () => {
    renderWithMantine(
      <>
        <EvidenceStandingBadge standing="waiting" />
        <EvidenceStandingBadge standing="verified" />
        <EvidenceStandingBadge standing="returned" />
        <EvidenceStandingBadge standing="replaced" />
      </>,
    );

    expect(fill("Verified")).toBe(badgeColours.success.bg);
    for (const label of ["Waiting", "Returned", "Replaced"]) {
      expect(fill(label)).not.toBe("");
      expect(fill(label)).not.toBe(badgeColours.success.bg);
    }
  });

  it("keeps its label on one line", () => {
    renderWithMantine(<EvidenceStandingBadge standing="returned" />);

    expectInlineStyle(screen.getByText("Returned"), {
      whiteSpace: "nowrap",
      overflowWrap: "normal",
    });
  });
});
