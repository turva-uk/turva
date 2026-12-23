/**
 * NotActivatedBadge tests: the mark on an organisation whose administrator has not joined.
 */

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { expectHoverHint, renderWithMantine } from "@/test/test-utils";
import NotActivatedBadge from "./NotActivatedBadge";

describe("NotActivatedBadge", () => {
  it("says the organisation is not activated, and why", async () => {
    renderWithMantine(<NotActivatedBadge />);

    const badge = screen.getByText("Not activated");
    expect(badge).toBeVisible();
    await expectHoverHint(
      badge,
      "Its first administrator has not accepted their invitation yet.",
    );
  });

  it("is drawn in the alert red", () => {
    renderWithMantine(<NotActivatedBadge />);

    const badge = screen.getByText("Not activated").closest(".mantine-Badge-root")!;
    expect(badge.getAttribute("style")).toContain("var(--alert-color)");
  });
});
