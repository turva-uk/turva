/**
 * OriginalTextPanel Component Tests
 *
 * It is always a filled panel labelled "Original text", and takes no label
 * or variant of its own.
 */

import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import OriginalTextPanel, { type OriginalTextPanelProps } from "./OriginalTextPanel";

describe("OriginalTextPanel", () => {
  it("is a filled panel labelled Original text", () => {
    renderWithMantine(<OriginalTextPanel>Stored words.</OriginalTextPanel>);

    const group = screen.getByRole("group", { name: "Original text" });

    expect(within(group).getByTestId("text-panel")).toHaveAttribute("data-variant", "filled");
    expect(within(group).getByText("Stored words.")).toBeInTheDocument();
  });

  it("takes no label or variant of its own", () => {
    const props: OriginalTextPanelProps = { children: "Words." };

    // @ts-expect-error A label is the panel's own, never the caller's.
    const withLabel: OriginalTextPanelProps = { children: "Words.", label: "Other" };
    // @ts-expect-error So is a variant.
    const withVariant: OriginalTextPanelProps = { children: "Words.", variant: "outlined" };

    expect(Object.keys(props)).toEqual(["children"]);
    expect([withLabel, withVariant]).toHaveLength(2);
  });
});
