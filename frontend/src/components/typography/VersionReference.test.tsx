/**
 * VersionReference tests: a commit reference, shortened, with its full form on hover.
 */

import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithMantine } from "@/test/test-utils";
import VersionReference from "./VersionReference";

const REFERENCE = "0123456789abcdef0123456789abcdef01234567";

describe("VersionReference", () => {
  it("shows the first eight characters in the body font, not as code", () => {
    renderWithMantine(<VersionReference reference={REFERENCE} />);

    const shown = screen.getByText("01234567");
    expect(shown.tagName).toBe("SPAN");
    expect(shown.closest("code")).toBeNull();
    expect(screen.queryByText(REFERENCE, { exact: false })).not.toBeInTheDocument();
  });

  it("shows the full reference in the app's tooltip on hover, not the browser's", async () => {
    renderWithMantine(<VersionReference reference={REFERENCE} />);

    await userEvent.hover(screen.getByText("01234567"));

    expect(await screen.findByRole("tooltip")).toHaveTextContent(`Saved version ${REFERENCE}`);
    expect(document.querySelector("[title]")).toBeNull();
  });
});
