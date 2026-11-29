/**
 * MitigationStatusBadge Component Tests
 */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { badgeColours } from "@/components/badge/badgeColours";
import { expectInlineStyle, renderWithMantine } from "@/test/test-utils";

import MitigationStatusBadge from "./MitigationStatusBadge";

/** The fill a badge is drawn with, from the style Mantine puts on its root. */
function fill(label: string): string {
  const badge = screen.getByText(label).closest<HTMLElement>(".mantine-Badge-root");
  if (!badge) throw new Error(`No badge says ${label}`);

  return badge.style.getPropertyValue("--badge-bg");
}

describe("MitigationStatusBadge", () => {
  it.each([
    ["proposed", "Proposed"],
    ["implemented", "Implemented"],
    ["verified", "Verified"],
    ["withdrawn", "Withdrawn"],
  ])("shows %s as %s", (status, label) => {
    renderWithMantine(<MitigationStatusBadge status={status} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("gives only verified the success colour", () => {
    renderWithMantine(
      <>
        <MitigationStatusBadge status="proposed" />
        <MitigationStatusBadge status="implemented" />
        <MitigationStatusBadge status="verified" />
        <MitigationStatusBadge status="withdrawn" />
        <MitigationStatusBadge status="under review" />
      </>,
    );

    expect(fill("Verified")).toBe(badgeColours.success.bg);
    for (const label of ["Proposed", "Implemented", "Withdrawn", "under review"]) {
      expect(fill(label)).not.toBe("");
      expect(fill(label)).not.toBe(badgeColours.success.bg);
    }
  });

  it("shows a status Turva does not know as it came, not as another", () => {
    renderWithMantine(<MitigationStatusBadge status="under review" />);

    expect(screen.getByText("under review")).toBeInTheDocument();
  });

  it.each(["Proposed", "Implemented", "Verified", "Withdrawn"])(
    "keeps %s on one line, with the badge as wide as its label",
    (label) => {
      renderWithMantine(<MitigationStatusBadge status={label.toLowerCase()} />);

      const text = screen.getByText(label);
      expectInlineStyle(text, { whiteSpace: "nowrap", overflowWrap: "normal" });
      const badge = text.closest<HTMLElement>(".mantine-Badge-root");
      if (!badge) throw new Error(`No badge says ${label}`);
      expectInlineStyle(badge, { minWidth: "max-content", maxWidth: "none" });
    },
  );

  it("lets a status Turva does not know wrap, as it may be any length", () => {
    renderWithMantine(<MitigationStatusBadge status="under review" />);

    expectInlineStyle(screen.getByText("under review"), { whiteSpace: "normal" });
  });
});
