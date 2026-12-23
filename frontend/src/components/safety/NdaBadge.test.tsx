/**
 * NdaBadge tests: the mark on a safety file held under an NDA.
 */

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { expectHoverHint, renderWithMantine } from "@/test/test-utils";
import NdaBadge from "./NdaBadge";

describe("NdaBadge", () => {
  it("says the file is under an NDA and not shareable, in sentence case", async () => {
    renderWithMantine(<NdaBadge />);

    const badge = screen.getByText("Under NDA: not shareable");
    expect(badge).toBeVisible();
    await expectHoverHint(badge, /never makes it public/);
  });
});
