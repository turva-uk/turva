/**
 * NdaBadge tests: the mark on a safety file held under an NDA.
 */

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithMantine } from "@/test/test-utils";
import NdaBadge from "./NdaBadge";

describe("NdaBadge", () => {
  it("says the file is under an NDA and not shareable, in sentence case", () => {
    renderWithMantine(<NdaBadge />);

    const badge = screen.getByText("Under NDA: not shareable");
    expect(badge).toBeVisible();
    expect(badge.closest("[title]")).toHaveAttribute(
      "title",
      expect.stringMatching(/never makes it public/),
    );
  });
});
