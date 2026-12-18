/**
 * NewerVersionNote: the line beside Save saying somebody saved a newer
 * version, as a status message a screen reader announces.
 */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";

import { NEWER_BESIDE_RECORD_SAVE } from "./documentSaveOutcome";
import NewerVersionNote from "./NewerVersionNote";

describe("NewerVersionNote", () => {
  it("shows nothing, and no status region, while there is nothing to say", () => {
    renderWithMantine(<NewerVersionNote />);

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("says the line as a status message once a newer version is found", () => {
    const { rerender } = renderWithMantine(<NewerVersionNote />);

    rerender(<NewerVersionNote message={NEWER_BESIDE_RECORD_SAVE} />);

    expect(screen.getByRole("status")).toHaveTextContent(NEWER_BESIDE_RECORD_SAVE);
  });
});
