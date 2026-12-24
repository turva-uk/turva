/**
 * OrganisationStatusBadge tests: whether an organisation is activated, as the operator sees it.
 */

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { expectHoverHint, renderWithMantine } from "@/test/test-utils";
import OrganisationStatusBadge from "./OrganisationStatusBadge";

describe("OrganisationStatusBadge", () => {
  it("says an activated organisation is active, and why", async () => {
    renderWithMantine(<OrganisationStatusBadge activated />);

    const badge = screen.getByText("Active");
    expect(badge).toBeVisible();
    await expectHoverHint(badge, "Its first administrator has accepted their invitation.");
  });

  it("marks one not activated yet with the Not activated badge", () => {
    renderWithMantine(<OrganisationStatusBadge activated={false} />);

    expect(screen.getByText("Not activated")).toBeVisible();
    expect(screen.queryByText("Active")).not.toBeInTheDocument();
  });
});
