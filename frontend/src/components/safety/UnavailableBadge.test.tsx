/**
 * UnavailableBadge tests: the mark on a listed safety file that cannot be read.
 */

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { expectHoverHint, renderWithMantine } from "@/test/test-utils";
import UnavailableBadge from "./UnavailableBadge";

describe("UnavailableBadge", () => {
  it("says the file is unavailable, and who can put it right", async () => {
    renderWithMantine(<UnavailableBadge />);

    const badge = screen.getByText("Unavailable");
    expect(badge).toBeVisible();
    await expectHoverHint(badge, /Ask an administrator to inspect its repository\.$/);
  });
});
