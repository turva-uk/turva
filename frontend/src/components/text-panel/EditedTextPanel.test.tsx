/**
 * EditedTextPanel Component Tests
 *
 * It is always an outlined panel labelled "Edited text (text causing formatting issues removed)",
 * and takes no label or variant of its own.
 */

import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { renderWithMantine } from "@/test/test-utils";
import EditedTextPanel, { type EditedTextPanelProps } from "./EditedTextPanel";

describe("EditedTextPanel", () => {
  it("is an outlined panel labelled Edited text, saying the text causing formatting issues is removed", () => {
    renderWithMantine(<EditedTextPanel>New words.</EditedTextPanel>);

    const group = screen.getByRole("group", {
      name: "Edited text (text causing formatting issues removed)",
    });

    expect(within(group).getByTestId("text-panel")).toHaveAttribute("data-variant", "outlined");
    expect(within(group).getByText("New words.")).toBeInTheDocument();
  });

  it("takes no label or variant of its own", () => {
    const props: EditedTextPanelProps = { children: "Words." };

    // @ts-expect-error A label is the panel's own, never the caller's.
    const withLabel: EditedTextPanelProps = { children: "Words.", label: "Other" };
    // @ts-expect-error So is a variant.
    const withVariant: EditedTextPanelProps = { children: "Words.", variant: "filled" };

    expect(Object.keys(props)).toEqual(["children"]);
    expect([withLabel, withVariant]).toHaveLength(2);
  });
});
